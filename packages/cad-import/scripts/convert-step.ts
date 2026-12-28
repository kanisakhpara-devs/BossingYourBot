// A team's STEP file → parts.glb for the labelling tool: one node per part, named by its number, in CAD coordinates
// (metres), plus parts.json with each part's name and box. Big files go through in pieces, each in its own process.
// Usage: tsx --conditions=source scripts/convert-step.ts <in.step | full.glb> <outDir>
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { freemem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { splitParts } from '../src/parts.js';
import { assemblyNames, parseStep, pruneStep } from '../src/stepPrune.js';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: convert-step <in.step> <outDir>');
/**
 * Most STEP text to read in one go. Small pieces are faster (a 35 MB Onshape file: 2:09 in pieces, 3:32 whole), but
 * every piece repeats the assemblies, so huge files get bigger ones. Not more than 25 MB: at 60, with 80 MB of assemblies
 * in each, OpenCascade filled its 2 GB of memory and gave back empty shapes.
 */
const MOST = (await stat(input)).size > 150e6 ? 25e6 : 12e6;
const here = fileURLToPath(new URL('.', import.meta.url));

const run = (script: string, ...args: string[]) =>
  new Promise<void>((ok, fail) => {
    const tsx = fileURLToPath(import.meta.resolve('tsx/cli'));
    const child = spawn(process.execPath, [tsx, '--conditions=source', join(here, script), ...args], {
      env: { ...process.env, DEFLECTION_MM: '0.3' },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    child.on('error', fail);
    child.on('exit', (code) => (code ? fail(new Error(`${script} failed (${code})`)) : ok()));
  });

await mkdir(outDir, { recursive: true });
const work = join(outDir, 'work');
let full = input;
if (!/\.glb$/i.test(input)) {
  full = join(work, 'full.glb');
  await mkdir(work, { recursive: true });
  if ((await stat(input)).size <= MOST) {
    console.log('Reading the STEP file…');
    await run('step-to-glb.ts', input, full);
  } else {
    console.log('This is a big file, so it is read in pieces. Splitting it…');
    await run('step-batches.ts', input, work, String(MOST / 1e6));
    const e = parseStep(await readFile(input, 'latin1'));
    const assemblies = assemblyNames(e);
    await writeFile(join(work, 'shared.step'), pruneStep(e, (n) => !assemblies.has(n)).text, 'latin1');
    const { readdir } = await import('node:fs/promises');
    const steps = (await readdir(work)).filter((f) => f.endsWith('.step')).sort();
    let done = 0;
    const todo = [...steps];
    // each piece can need 2 GB
    const workers = Math.min(Math.max(Math.floor(freemem() / 3e9), 1), 3);
    const say = () => console.log(`Read ${done} of ${steps.length} pieces. Each can take several minutes…`);
    say();
    const worker = async () => {
      for (let f = todo.shift(); f; f = todo.shift()) {
        await run('step-to-glb.ts', join(work, f), join(work, f.replace('.step', '.glb')));
        done++;
        say();
      }
    };
    await Promise.all(Array.from({ length: workers }, worker));
    console.log('Joining the pieces…');
    const glbs = steps.filter((f) => f !== 'shared.step').map((f) => join(work, f.replace('.step', '.glb')));
    await run('merge-glb.ts', full, join(work, 'shared.glb'), ...glbs);
  }
}
console.log('Tidying up the parts…');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const { doc, parts, dropped } = await splitParts(await io.read(full));
if (!parts.length) throw new Error('No parts were found in this file.');
await writeFile(join(outDir, 'parts.glb'), await io.writeBinary(doc));
await writeFile(join(outDir, 'parts.json'), JSON.stringify(parts)); // last: the tool takes it as "done"
await rm(work, { recursive: true, force: true });
console.log(`Done: ${parts.length} parts, ${dropped} screws and other tiny ones left out.`);
