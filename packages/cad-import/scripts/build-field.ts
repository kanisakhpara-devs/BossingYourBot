// Builds the BIOBUZZ field assets for the app from the cached full-detail GLB (see step-to-glb.ts):
//   apps/web/public/fields/biobuzz/field.glb            decimated visual model (no game pieces)
//   apps/web/public/fields/biobuzz/collision.json       simplified triangle meshes for Rapier
// Usage: tsx --conditions=source scripts/build-field.ts <biobuzz-full.glb> <outDir>
// Frame: the Onshape export is already Z-up, metres, centred on the field; red alliance at −x (matches SimBot).
import { mkdir, writeFile } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { dedup, flatten, join, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-field <biobuzz-full.glb> <outDir>');

/** Game pieces become physics objects in a later milestone; they are not part of the static field. */
const PIECE = /Pollen|Nectar/;
/** Field structure the robot can hit. The perimeter uses SimBot's own wall boxes (smooth, no panel seams). */
const COLLIDES = /Frame|Flower|Hive/;
const VISUAL_ERROR = Number(process.env.VISUAL_ERROR ?? 0.005);
const COLLISION_ERROR = Number(process.env.COLLISION_ERROR ?? 0.02);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

const top = (doc: Document) => {
  const root = doc.getRoot().listScenes()[0]!.listChildren()[0]!;
  const field = root.listChildren().find((n) => n.getName().includes('BIOBUZZ')) ?? root;
  return field.listChildren();
};
const removeTree = (n: Node) => {
  n.listChildren().forEach(removeTree);
  n.dispose();
};
const triangles = (doc: Document) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);

// ---- visual
const vis = await io.read(input);
for (const n of top(vis)) if (PIECE.test(n.getName())) removeTree(n);
const before = triangles(vis);
const perGroup = (doc: Document) => {
  const count = (n: Node): number =>
    (n
      .getMesh()
      ?.listPrimitives()
      .reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0) ?? 0) +
    n.listChildren().reduce((s, c) => s + count(c), 0);
  const by = new Map<string, number>();
  for (const c of top(doc)) {
    const k = c.getName().replace(/<\d+>/, '').replace(/,.*$/, '').trim();
    by.set(k, (by.get(k) ?? 0) + count(c));
  }
  return [...by]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${v}`)
    .join(', ');
};
console.log('visual before:', perGroup(vis));
// error is a fraction of each mesh's size: 0.005 keeps a few mm on field-sized parts.
await vis.transform(
  stripNormals,
  weld(),
  simplify({ simplifier: MeshoptSimplifier, error: VISUAL_ERROR, ratio: 0 }),
);
console.log('visual after: ', perGroup(vis));
// quantize stores positions/normals as 16/8-bit integers: about half the bytes, invisible at field scale.
await vis.transform(flatten(), join(), dedup(), prune(), quantize());
await mkdir(outDir, { recursive: true });
const glb = await io.writeBinary(vis);
await writeFile(joinPath(outDir, 'field.glb'), glb);
console.log(`visual: ${before} → ${triangles(vis)} triangles, ${(glb.byteLength / 1e6).toFixed(1)} MB`);

// ---- collision
const col = await io.read(input);
for (const n of top(col)) if (!COLLIDES.test(n.getName())) removeTree(n);
// no flatten() here: meshes must stay under their named groups; world matrices are applied below.
await col.transform(
  stripNormals,
  weld(),
  simplify({ simplifier: MeshoptSimplifier, error: COLLISION_ERROR, ratio: 0 }),
);
const meshes: { name: string; positions: number[]; indices: number[] }[] = [];
for (const group of top(col)) {
  const positions: number[] = [];
  const indices: number[] = [];
  const visit = (n: Node) => {
    const m = n.getMesh();
    const w = n.getWorldMatrix();
    for (const p of m?.listPrimitives() ?? []) {
      const pos = p.getAttribute('POSITION');
      const idx = p.getIndices();
      if (!pos || !idx) continue;
      const base = positions.length / 3;
      const v = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v);
        const [x, y, z] = v as [number, number, number];
        positions.push(
          round(w[0] * x + w[4] * y + w[8] * z + w[12]),
          round(w[1] * x + w[5] * y + w[9] * z + w[13]),
          round(w[2] * x + w[6] * y + w[10] * z + w[14]),
        );
      }
      for (let i = 0; i < idx.getCount(); i++) indices.push(base + idx.getScalar(i));
    }
    n.listChildren().forEach(visit);
  };
  visit(group);
  if (indices.length) meshes.push({ name: group.getName(), positions, indices });
}
const json = JSON.stringify({ source: 'BIOBUZZ Onshape field, see docs/samples/README.md', meshes });
await writeFile(joinPath(outDir, 'collision.json'), json);
console.log(
  `collision: ${meshes.map((m) => `${m.name} ${m.indices.length / 3}`).join(', ')}; ${(json.length / 1e6).toFixed(2)} MB`,
);

/**
 * OpenCascade gives every CAD face its own vertices (normals differ along edges), so faces share no vertices and
 * the simplifier must keep every face edge. Dropping normals lets weld() join faces; with no normals, three.js flat-shades the mesh (fine for CAD).
 */
function stripNormals(doc: Document) {
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) p.setAttribute('NORMAL', null);
}

function round(v: number) {
  return Math.round(v * 1e4) / 1e4; // 0.1 mm
}
