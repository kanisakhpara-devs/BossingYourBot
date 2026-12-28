// Compiles a team's FTC project and runs its OpModes on the simulated robot, in a Java program of its own: that one can be
// ended when the code gets stuck. The Java side is in packages/backend/java.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { HubSense, OpModeInfo, TeamCodeMessage, TeamCodeState } from '@bossingyourbot/protocol';
import { librariesIn, repositoriesIn } from './gradle.js';
import { compile, filesIn, findJava, javaIn, problemsIn } from './java.js';
import { getLibraries } from './libraries.js';

/** How long an OpMode may take to stop. The Driver Station gives it about as long. */
const STOP_MS = 1500;
const CLOSED: TeamCodeState = { project: 'closed', problems: [], opModes: [], running: 'no' };

/** The project cannot be opened, and why. */
class Trouble extends Error {}

const isDir = async (p: string) => !!(await stat(p).catch(() => undefined))?.isDirectory();

export class TeamCode {
  state: TeamCodeState = CLOSED;
  private readonly home = process.env.BOSSINGYOURBOT_DATA ?? join(homedir(), '.bossingyourbot');
  private program?: ChildProcess;
  private watcher?: FSWatcher;
  /** Counts open() calls, so an older one that is still busy notices that it does not matter any more. */
  private turn = 0;
  private changed = false;
  private killTimer?: NodeJS.Timeout;

  constructor(private readonly tell: (m: TeamCodeMessage) => void) {}

  private set(change: Partial<TeamCodeState>) {
    this.state = { ...this.state, ...change };
    this.tell({ type: 'team.state', state: this.state });
  }

  async open(path: string) {
    const turn = ++this.turn;
    const busy = (step: string) => {
      if (turn !== this.turn) throw new Trouble();
      this.set({ step });
    };
    this.end();
    this.watcher?.close();
    this.changed = false;
    this.set({ ...CLOSED, project: 'busy', path, step: 'Looking for Java' });
    try {
      const java = await findJava();
      if (!java)
        throw new Trouble(
          'This needs Java 17 or newer to compile your code. Android Studio brings it: install that, then try again.',
        );
      const { root, source } = await this.find(path);
      const read = (f: string) => readFile(join(root, f), 'utf8').catch(() => '');
      const gradle = await Promise.all(
        [
          'build.dependencies.gradle',
          'TeamCode/build.gradle',
          'TeamCode/build.gradle.kts',
          'build.gradle',
          'build.gradle.kts',
          'settings.gradle',
        ].map(read),
      );
      const wanted = librariesIn(...gradle);
      if (!wanted.some((l) => l.name === 'RobotCore'))
        throw new Trouble(
          `${basename(root)} does not say which FTC SDK it uses. Pick the folder you open in Android Studio, the one with TeamCode in it.`,
        );
      const { jars, missing } = await getLibraries(
        wanted,
        repositoriesIn(...gradle),
        join(this.home, 'libraries'),
        busy,
      );
      for (const m of missing) this.log(`${m} could not be found, so it was left out.`);
      const ours = await this.ours(java, jars, busy);

      busy('Compiling your code');
      const sources = await filesIn(source, '.java');
      if (!sources.length)
        throw new Trouble(
          (await filesIn(source, '.kt')).length
            ? 'This project is written in Kotlin. Only Java works for now.'
            : 'There is no code in TeamCode yet.',
        );
      const classes = join(
        this.home,
        'compiled',
        createHash('sha1').update(source).digest('hex').slice(0, 12),
        'classes',
      );
      await rm(classes, { recursive: true, force: true });
      const classPath = [ours.over, ours.runner, ...jars, ours.stub];
      const result = await compile(java, sources, classPath, classes);
      if (turn !== this.turn) return;
      this.watch(source, path);
      if (!result.ok) {
        const problems = problemsIn(result.text, source);
        this.set({
          project: 'broken',
          step: undefined,
          problems,
          trouble: problems.length
            ? undefined
            : result.text.trim().slice(0, 600) || 'It could not be compiled.',
        });
        return;
      }
      busy('Starting your code');
      this.start(java, [ours.over, ours.runner, classes, ...jars, ours.stub], classes);
    } catch (e) {
      if (turn !== this.turn) return;
      if (!(e instanceof Error)) throw e;
      this.set({ project: 'broken', step: undefined, trouble: e.message });
    }
  }

  /** The project's folder, and where its code is. TeamCode itself works as well. */
  private async find(path: string) {
    for (const root of [path, join(path, '..')]) {
      const source = join(root, 'TeamCode/src/main/java');
      if (await isDir(source)) return { root, source };
    }
    throw new Trouble(
      (await isDir(path))
        ? 'There is no TeamCode in this folder. Pick the folder you open in Android Studio.'
        : 'This folder does not exist.',
    );
  }

  /** Our own Java, compiled once for each version of the SDK. */
  private async ours(java: string, jars: string[], busy: (step: string) => void) {
    // next to this file in the installed app, two folders up in the repo
    const here = fileURLToPath(new URL('.', import.meta.url));
    const from = (await isDir(join(here, 'java'))) ? join(here, 'java') : join(here, '../../java');
    const files = await filesIn(from, '.java');
    const key = createHash('sha1').update(java);
    for (const f of files) key.update(await readFile(f));
    for (const j of jars) if (/RobotCore|Hardware/.test(j)) key.update(j);
    const dir = join(this.home, 'runner', key.digest('hex').slice(0, 12));
    const [stub, over, runner] = [join(dir, 'stub'), join(dir, 'override'), join(dir, 'runner')];
    const done = { stub, over, runner };
    if (await isDir(runner)) return done;
    busy('Getting the simulator ready for this SDK');
    // read here and written there: javac cannot see into the installed app's archive
    const copies = join(dir, 'java');
    const { writeFile } = await import('node:fs/promises');
    const copied = await Promise.all(
      files.map(async (f) => {
        const to = join(copies, f.slice(from.length + 1));
        await mkdir(join(to, '..'), { recursive: true });
        await writeFile(to, await readFile(f));
        return to;
      }),
    );
    const part = (name: string) => copied.filter((f) => f.slice(copies.length + 1).startsWith(name));
    for (const [name, out, on] of [
      ['stub', stub, []],
      ['override', over, [...jars, stub]],
      ['runner', runner, [over, ...jars, stub]],
    ] as const) {
      const r = await compile(java, part(name), [...on], out);
      if (r.ok) continue;
      await rm(dir, { recursive: true, force: true });
      console.error(r.text);
      throw new Trouble(
        'The simulator does not work with the version of the FTC SDK that this project uses.',
      );
    }
    return done;
  }

  private log(line: string) {
    this.tell({ type: 'team.log', line });
  }

  private start(java: string, classPath: string[], classes: string) {
    const files = join(this.home, 'files');
    void mkdir(files, { recursive: true });
    const program = spawn(
      javaIn(java),
      [
        '-Xmx512m',
        '-XX:+UseSerialGC',
        `-Dbossingyourbot.files=${files}`,
        '-cp',
        classPath.join(delimiter),
        'com.qualcomm.robotcore.eventloop.opmode.Runner',
        classes,
      ],
      { cwd: this.home, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    this.program = program;
    program.stdin.on('error', () => {}); // it has ended: exit says so
    createInterface({ input: program.stderr }).on('line', (l) => this.log(l));
    createInterface({ input: program.stdout }).on('line', (l) => {
      if (program === this.program) this.hear(l);
    });
    program.on('error', (e) =>
      this.set({ project: 'broken', step: undefined, trouble: `Java did not start: ${e.message}` }),
    );
    program.on('exit', () => {
      if (program !== this.program) return;
      this.program = undefined;
      clearTimeout(this.killTimer);
      if (this.state.project === 'busy')
        return this.set({
          project: 'broken',
          step: undefined,
          trouble: 'Your code could not be started. The messages below may say why.',
        });
      const crash =
        this.state.running === 'no' ? undefined : (this.state.crash ?? 'The program ended all of a sudden.');
      this.set({ running: 'no', crash });
      // ready for the next Init
      this.start(java, classPath, classes);
    });
  }

  private hear(line: string) {
    if (!line.startsWith('{')) return this.log(line);
    const m = JSON.parse(line) as { t: string; [k: string]: unknown };
    switch (m.t) {
      case 'list':
        return this.set({ project: 'ready', step: undefined, opModes: m.ops as OpModeInfo[] });
      case 'cmd':
        return this.tell({
          type: 'team.command',
          command: { m: m.m, s: m.s, c: m.c } as Extract<
            TeamCodeMessage,
            { type: 'team.command' }
          >['command'],
        });
      case 'tel':
        return this.tell({ type: 'team.telemetry', lines: m.l as string[] });
      case 'log':
        return this.log(m.x as string);
      case 'phase': {
        const phase = m.p as 'init' | 'waiting' | 'running' | 'stopping' | 'stopped';
        if (phase !== 'stopped') return this.set({ running: phase });
        clearTimeout(this.killTimer);
        this.set({ running: 'no', crash: m.e as string | undefined });
        if (this.changed && this.state.path) void this.open(this.state.path);
      }
    }
  }

  private say(m: unknown) {
    if (this.program?.stdin?.writable) this.program.stdin.write(`${JSON.stringify(m)}\n`);
  }

  init(opMode: string) {
    if (this.state.project !== 'ready' || this.state.running !== 'no') return;
    if (!this.state.opModes.some((o) => o.id === opMode)) return;
    this.set({ running: 'init', opMode, crash: undefined });
    this.tell({ type: 'team.telemetry', lines: [] });
    this.say({ t: 'init', c: opMode });
  }

  startOpMode() {
    if (this.state.running === 'init' || this.state.running === 'waiting') this.say({ t: 'start' });
  }

  stop() {
    if (this.state.running === 'no' || this.state.running === 'stopping') return;
    this.set({ running: 'stopping' });
    this.say({ t: 'stop' });
    const program = this.program;
    this.killTimer = setTimeout(() => {
      this.state.crash =
        'It did not stop by itself, so it was ended. A loop in it probably does not check opModeIsActive().';
      program?.kill();
    }, STOP_MS);
  }

  sense(s: HubSense) {
    if (this.state.running !== 'no') this.say({ t: 'sense', ...s });
  }

  /** Compiles again when a file is saved, or after the OpMode that is running. */
  private watch(source: string, path: string) {
    let wait: NodeJS.Timeout | undefined;
    this.watcher = watch(source, { recursive: true }, (_, name) => {
      if (name && !name.endsWith('.java')) return;
      clearTimeout(wait);
      wait = setTimeout(() => {
        if (this.state.running === 'no') void this.open(path);
        else this.changed = true;
      }, 600);
    });
    this.watcher.on('error', () => {}); // the folder was moved: the next open says so
  }

  /** Ends the program, and with it whatever it runs. */
  private end() {
    clearTimeout(this.killTimer);
    const p = this.program;
    this.program = undefined;
    p?.kill();
  }

  close() {
    this.turn++;
    this.end();
    this.watcher?.close();
    this.set(CLOSED);
  }
}
