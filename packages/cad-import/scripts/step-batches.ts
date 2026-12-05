// Splits a STEP assembly that is too big for OpenCascade's 2 GB WASM heap into several smaller STEP files.
// Every batch keeps all assemblies (so placements stay right) and a share of the leaf parts, ≤ maxMB of geometry.
// Convert each batch with step-to-glb.ts, then join them with merge-glb.ts: the meshes are in assembly space.
// Usage: tsx --conditions=source scripts/step-batches.ts <in.step> <outDir> [maxMB=60]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assemblyNames, parseStep, partStats, pruneStep } from '../src/stepPrune.js';

const [input, outDir, max = '60'] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: step-batches <in.step> <outDir> [maxMB]');
const e = parseStep(await readFile(input, 'latin1'));
const assemblies = assemblyNames(e);
const sizes = new Map<string, number>();
for (const s of partStats(e))
  if (!assemblies.has(s.name)) sizes.set(s.name, (sizes.get(s.name) ?? 0) + s.bytes);

// Greedy bin packing, biggest first.
const bins: { names: Set<string>; bytes: number }[] = [];
for (const [name, bytes] of [...sizes].sort((a, b) => b[1] - a[1])) {
  const bin = bins.find((b) => b.bytes + bytes <= Number(max) * 1e6);
  if (bin) {
    bin.names.add(name);
    bin.bytes += bytes;
  } else bins.push({ names: new Set([name]), bytes });
}
await mkdir(outDir, { recursive: true });
for (const [i, bin] of bins.entries()) {
  const r = pruneStep(e, (name) => !assemblies.has(name) && !bin.names.has(name));
  const file = join(outDir, `batch-${String(i).padStart(2, '0')}.step`);
  await writeFile(file, r.text, 'latin1');
  console.log(`${file}: ${bin.names.size} part names, ${(bin.bytes / 1e6).toFixed(0)} MB geometry`);
}
console.log(`assemblies kept in every batch: ${[...assemblies].join(', ')}`);
