// Usage: npm run step-to-glb -w @bossingyourbot/cad-import -- <in.step> <out.glb>
// Slow for big files (the goBILDA Starter Bot's 420 MB STEP takes ~12 min and ~3 GB RAM), so run it once
// and keep the output in .cache/. build-sample-robot.ts works from that cached GLB.
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { occtToGltf, readStep } from '../src/step.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: step-to-glb <in.step> <out.glb>');
  process.exit(2);
}
const t0 = Date.now();
// DEFLECTION_MM env: absolute chord tolerance (for assemblies); default is relative to each shape's size.
const mm = Number(process.env.DEFLECTION_MM);
const res = await readStep(
  new Uint8Array(await readFile(input)),
  mm ? { absoluteDeflection: mm / 1000 } : {},
);
console.log(`read ${res.meshes.length} meshes in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const names = new Map<string, number>();
for (const m of res.meshes) names.set(m.name, (names.get(m.name) ?? 0) + 1);
console.log('mesh names (count):', [...names].map(([n, c]) => `${n}×${c}`).join(', '));
let pos = 0;
let idx = 0;
let withPos = 0;
let withIdx = 0;
for (const m of res.meshes) {
  const p = m.attributes?.position?.array?.length ?? 0;
  const i = m.index?.array?.length ?? 0;
  pos += p;
  idx += i;
  if (p) withPos++;
  if (i) withIdx++;
}
console.log(`meshes with positions: ${withPos}, with indices: ${withIdx}; floats ${pos}, indices ${idx}`);
console.log(
  'first mesh keys:',
  Object.keys(res.meshes[0] ?? {}),
  JSON.stringify(res.meshes[0]).slice(0, 300),
);
const doc = occtToGltf(res);
console.log('glTF meshes:', doc.getRoot().listMeshes().length);
await new NodeIO().write(output, doc);
console.log(`wrote ${output}`);
