// Gets the libraries of an FTC project as plain jars. Android Studio has usually downloaded them already, so its copies come
// first; the rest is downloaded from Maven Central and the project's own repositories, like Android Studio would.
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { needsOf, type Library } from './gradle.js';

const CENTRAL = 'https://repo1.maven.org/maven2';
const GRADLE = join(process.env.GRADLE_USER_HOME ?? join(homedir(), '.gradle'), 'caches/modules-2/files-2.1');
/** The SDK's date library in its Android form reads its time zones from the phone; the plain one brings them along. */
const INSTEAD: Record<string, Library> = {
  'com.jakewharton.threetenabp:threetenabp': { group: 'org.threeten', name: 'threetenbp', version: '1.6.9' },
};

const idOf = (l: Library) => `${l.group}:${l.name}`;
/** Part of a file name and of an address, so nothing else may be in it. */
const safe = (l: Library) =>
  [l.group, l.name, l.version].every((s) => /^[\w.+-]+$/.test(s) && !s.includes('..'));

async function fromGradle(l: Library, ends: string): Promise<Uint8Array | undefined> {
  const dir = join(GRADLE, l.group, l.name, l.version);
  for (const hash of await readdir(dir).catch(() => []))
    for (const f of await readdir(join(dir, hash)).catch(() => []))
      if (f === `${l.name}-${l.version}${ends}`) return readFile(join(dir, hash, f));
  return undefined;
}

async function download(l: Library, ends: string, repositories: string[]): Promise<Uint8Array | undefined> {
  let offline: unknown;
  let answered = false;
  for (const repo of repositories) {
    const url = `${repo}/${l.group.replaceAll('.', '/')}/${l.name}/${l.version}/${l.name}-${l.version}${ends}`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      answered = true;
      if (r.ok) return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      offline = e;
    }
  }
  if (!answered && offline)
    throw new Error(`${l.name} ${l.version} has to be downloaded once. Check your internet, then try again.`);
  return undefined;
}

/** Jars of one library, in our own folder. None if nobody has it. */
async function jarsOf(l: Library, home: string, repositories: string[]): Promise<string[]> {
  const dir = join(home, l.group, l.name, l.version);
  const have = async () => (await readdir(dir)).filter((f) => f.endsWith('.jar')).map((f) => join(dir, f));
  if (await stat(dir).catch(() => undefined)) return have();

  const get = async (ends: string) => (await fromGradle(l, ends)) ?? (await download(l, ends, repositories));
  const files: Record<string, Uint8Array> = {};
  const jar = (await fromGradle(l, '.aar')) ? undefined : await get('.jar');
  if (jar) files[`${l.name}.jar`] = jar;
  else {
    const aar = await get('.aar');
    if (!aar) return [];
    for (const [path, data] of Object.entries(
      unzipSync(aar, { filter: (f) => /^(classes|libs\/[^/]+)\.jar$/.test(f.name) }),
    ))
      files[path === 'classes.jar' ? `${l.name}.jar` : path.slice('libs/'.length)] = data;
  }
  // all or nothing: a folder that is there counts as complete
  const half = `${dir}.${process.pid}.part`;
  await mkdir(half, { recursive: true });
  for (const [name, data] of Object.entries(files)) await writeFile(join(half, name), data);
  await rename(half, dir).catch(async (e: unknown) => {
    if (!(await stat(dir).catch(() => undefined))) throw e; // someone else was faster, which is fine
  });
  return have();
}

async function pomOf(l: Library, home: string, repositories: string[]) {
  const file = join(home, 'poms', `${l.group}-${l.name}-${l.version}.pom`);
  const known = await readFile(file, 'utf8').catch(() => undefined);
  if (known !== undefined) return known;
  const data = (await fromGradle(l, '.pom')) ?? (await download(l, '.pom', repositories));
  const text = data ? strFromU8(data) : '';
  await mkdir(join(home, 'poms'), { recursive: true });
  await writeFile(file, text);
  return text;
}

export interface Libraries {
  jars: string[];
  /** Libraries nobody has: the code may do without them. */
  missing: string[];
}

export async function getLibraries(
  wanted: Library[],
  repositories: string[],
  home: string,
  step: (text: string) => void,
): Promise<Libraries> {
  const from = [CENTRAL, ...repositories];
  const chosen = new Map<string, Library>();
  let queue = wanted;
  // the project's own choice of a version wins over what a library asks for
  while (queue.length) {
    const level = queue
      .map((l) => INSTEAD[idOf(l)] ?? l)
      .filter((l) => safe(l) && !chosen.has(idOf(l)) && !!chosen.set(idOf(l), l));
    step('Looking up the libraries it uses');
    queue = (await Promise.all(level.map((l) => pomOf(l, home, from)))).flatMap(needsOf);
  }
  const all = [...chosen.values()];
  let left = all.length;
  const found = await Promise.all(
    all.map(async (l) => {
      const jars = await jarsOf(l, home, from);
      step(`Getting the libraries it uses, ${--left} to go`);
      return jars;
    }),
  );
  return {
    jars: found.flat(),
    missing: all.filter((_, i) => !found[i]!.length).map((l) => `${l.name} ${l.version}`),
  };
}
