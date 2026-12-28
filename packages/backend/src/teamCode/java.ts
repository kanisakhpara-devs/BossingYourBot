// Finds a Java that can compile, and compiles with it. Android Studio, where FTC code is written, brings one.
import { execFile } from 'node:child_process';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join, relative } from 'node:path';
import type { CodeProblem } from '@bossingyourbot/protocol';

const exe = (name: string) => (process.platform === 'win32' ? `${name}.exe` : name);

/** The folder with bin/java and bin/javac. */
export async function findJava(): Promise<string | undefined> {
  const { env } = process;
  const programs = [env.ProgramFiles, env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')].filter(
    (p): p is string => !!p,
  );
  const inside = async (dir: string, name: RegExp, rest = '') =>
    (await readdir(dir).catch(() => [])).filter((f) => name.test(f)).map((f) => join(dir, f, rest));
  const places = [
    ...(await Promise.all(programs.map((p) => inside(join(p, 'Android'), /^Android Studio/, 'jbr')))).flat(),
    ...(await Promise.all(programs.map((p) => inside(p, /^Android Studio/, 'jbr')))).flat(),
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
    '/opt/android-studio/jbr',
    join(homedir(), 'android-studio/jbr'),
    env.JAVA_HOME,
    ...(
      await Promise.all(
        programs.flatMap((p) =>
          ['Eclipse Adoptium', 'Microsoft', 'Java', 'Zulu'].map((d) => inside(join(p, d), /jdk|zulu/i)),
        ),
      )
    ).flat(),
  ];
  for (const home of places) {
    if (!home || !(await stat(join(home, 'bin', exe('javac'))).catch(() => undefined))) continue;
    // FTC code is Java 8, but the libraries of a season can need up to 17
    const version = await run(join(home, 'bin', exe('javac')), ['-version']).then(
      (r) => /javac (\d+)/.exec(r.text)?.[1],
    );
    if (Number(version) >= 17) return home;
  }
  return undefined;
}

export const javaIn = (home: string) => join(home, 'bin', exe('java'));

function run(file: string, args: string[]) {
  return new Promise<{ ok: boolean; text: string }>((done) =>
    execFile(file, args, { maxBuffer: 20e6, windowsHide: true }, (e, out, err) =>
      done({ ok: !e, text: `${err}${out}` }),
    ),
  );
}

export async function filesIn(dir: string, ending: string): Promise<string[]> {
  const all = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return all.filter((f) => f.isFile() && f.name.endsWith(ending)).map((f) => join(f.parentPath, f.name));
}

/** javac's own words: "C:\\…\\Shooter.java:12: error: cannot find symbol", then the line and more about it. */
export function problemsIn(text: string, root: string): CodeProblem[] {
  const out: CodeProblem[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(.+\.java):(\d+): error: (.*)$/.exec(line);
    if (m)
      out.push({ file: relative(root, m[1]!).replaceAll('\\', '/'), line: Number(m[2]), message: m[3]! });
    // which name it did not find
    const symbol = /^\s+symbol:\s+(.+)$/.exec(line)?.[1]?.replace(/\s+/g, ' ');
    if (symbol && out.length) out.at(-1)!.message += ` (${symbol})`;
  }
  return out;
}

export async function compile(
  java: string,
  sources: string[],
  classPath: string[],
  out: string,
): Promise<{ ok: boolean; text: string }> {
  await mkdir(out, { recursive: true });
  // in a file, as Windows only takes 32,000 characters
  const args = join(out, '..', 'javac.args');
  const quoted = (s: string) => `"${s.replaceAll('\\', '/')}"`;
  await writeFile(
    args,
    [
      '-nowarn -proc:none -g -encoding UTF-8 -Xmaxerrs 50',
      `-d ${quoted(out)}`,
      `-cp ${quoted(classPath.join(delimiter))}`,
      ...sources.map(quoted),
    ].join('\n'),
  );
  return run(join(java, 'bin', exe('javac')), ['-J-Duser.language=en', `@${args}`]);
}
