// Builds the BIOBUZZ field assets for the app from the cached full-detail GLB (see step-to-glb.ts):
//   apps/web/public/fields/biobuzz/field.glb            decimated visual model (no game pieces)
//   apps/web/public/fields/biobuzz/collision.json       simplified triangle meshes for Rapier
//   apps/web/public/fields/biobuzz/pieces.json          POLLEN and NECTAR start positions (centre + radius);
//                                                       "stock" NECTAR waits with the human players
// Usage: tsx --conditions=source scripts/build-field.ts <biobuzz-full.glb> <outDir>
// Frame: the Onshape export is already Z-up, metres, centred on the field; red alliance at −x (matches BossingYourBot).
import { mkdir, writeFile } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import { NodeIO, getBounds, type Document, type Material, type Node } from '@gltf-transform/core';
import { dedup, flatten, join, prune, quantize, weld } from '@gltf-transform/functions';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplifyAbsolute, stripNormals } from '../src/mesh.js';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-field <biobuzz-full.glb> <outDir>');

/** Game pieces become physics objects in a later milestone; they are not part of the static field. */
const PIECE = /Pollen|Nectar/;
const HIVE = /Hive/;
/** Largest surface deviation in metres (see simplifyAbsolute): 2 mm to look at, 5 mm to hit. */
const VISUAL_ERROR = Number(process.env.VISUAL_ERROR_MM ?? 2) / 1000;
const COLLISION_ERROR = Number(process.env.COLLISION_ERROR_MM ?? 5) / 1000;
/**
 * What the robot and the balls can hit, and how closely. A FLOWER is finer: its 4 in opening is only 5 mm wider than
 * a NECTAR all round. The perimeter uses BossingYourBot's own wall boxes (smooth, no panel seams).
 */
const COLLIDES: [RegExp, number][] = [
  [/Flower/, 0.001],
  [/Frame|Hive/, COLLISION_ERROR],
];
/** Clear parts on the real field: the CELL walls of each HIVE and the perimeter's polycarbonate panels. */
const CLEAR = /Goal [A-Za-z]+ Skin|Side Glass/;
/** Inner face of the perimeter rails (same as the physics walls). NECTAR beyond it is human-player stock. */
const WALL_INNER = 1.793;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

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
// Every ball is a piece, drawn from balls.glb. "stock" ones wait outside the perimeter: the human players' NECTAR, and
// the POLLEN the other robots pre-load, which never enters.
const inField = (n: Node) => {
  const b = getBounds(n);
  return [0, 1].every((i) => Math.abs((b.min[i]! + b.max[i]!) / 2) < WALL_INNER);
};
const playable = (n: Node) => PIECE.test(n.getName());
const pieces = top(vis)
  .filter(playable)
  .map((n) => {
    const b = getBounds(n);
    const name = n.getName();
    return {
      kind: /Pollen/.test(name) ? 'pollen' : 'nectar',
      color: /Red/.test(name) ? 'red' : /Blue/.test(name) ? 'blue' : 'yellow',
      p: [0, 1, 2].map((i) => round((b.min[i]! + b.max[i]!) / 2)),
      r: round((b.max[0]! - b.min[0]! + b.max[1]! - b.min[1]!) / 4),
      ...(inField(n) ? {} : { stock: true }),
    };
  });
for (const n of top(vis)) if (playable(n)) removeTree(n);
// HIVEs tip, so each is its own model (hive-blue.glb, hive-red.glb) that the app rotates about its pivot
for (const n of top(vis)) if (HIVE.test(n.getName())) removeTree(n);
makeClear(vis);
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
await vis.transform(stripNormals, weld(), (d: Document) => simplifyAbsolute(d, VISUAL_ERROR));
console.log('visual after: ', perGroup(vis));
// quantize stores positions/normals as 16/8-bit integers: about half the bytes, invisible at field scale.
await vis.transform(flatten(), join(), dedup(), prune(), quantize());
await mkdir(outDir, { recursive: true });
const glb = await io.writeBinary(vis);
await writeFile(joinPath(outDir, 'field.glb'), glb);
console.log(`visual: ${before} → ${triangles(vis)} triangles, ${(glb.byteLength / 1e6).toFixed(1)} MB`);

// ---- one model per HIVE, in world coordinates like the field (the app rotates it about the physics pivot)
for (const color of ['blue', 'red']) {
  const doc = await io.read(input);
  const mine = (n: Node) => HIVE.test(n.getName()) && n.getName().toLowerCase().includes(color);
  for (const n of top(doc)) if (!mine(n)) removeTree(n);
  makeClear(doc);
  await doc.transform(stripNormals, weld(), (d: Document) => simplifyAbsolute(d, VISUAL_ERROR));
  await doc.transform(flatten(), join(), dedup(), prune(), quantize());
  const bytes = await io.writeBinary(doc);
  await writeFile(joinPath(outDir, `hive-${color}.glb`), bytes);
  console.log(`hive-${color}: ${triangles(doc)} triangles, ${(bytes.byteLength / 1e6).toFixed(2)} MB`);
}

// ---- collision
const meshes: { name: string; positions: number[]; indices: number[] }[] = [];
for (const [part, error] of COLLIDES) {
  const col = await io.read(input);
  for (const n of top(col)) if (!part.test(n.getName())) removeTree(n);
  // no flatten() here: meshes must stay under their named groups; world matrices are applied below.
  await col.transform(stripNormals, weld(), (d: Document) => simplifyAbsolute(d, error));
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
}
const json = JSON.stringify({ source: 'BIOBUZZ Onshape field, see docs/samples/README.md', meshes });
await writeFile(joinPath(outDir, 'collision.json'), json);
await writeFile(
  joinPath(outDir, 'pieces.json'),
  JSON.stringify({ source: 'BIOBUZZ Onshape field, see docs/samples/README.md', pieces }),
);
console.log(`pieces: ${pieces.length}`);
console.log(
  `collision: ${meshes.map((m) => `${m.name} ${m.indices.length / 3}`).join(', ')}; ${(json.length / 1e6).toFixed(2)} MB`,
);

/** Gives the CLEAR parts a see-through copy of their material (join() keeps different materials apart). */
function makeClear(doc: Document) {
  const clear = new Map<Material | null, Material>();
  const visit = (n: Node) => {
    for (const prim of n.getMesh()?.listPrimitives() ?? []) {
      const m = prim.getMaterial();
      let c = clear.get(m);
      if (!c) {
        const rgb = m?.getBaseColorFactor() ?? [1, 1, 1, 1];
        c = doc.createMaterial('clear').setBaseColorFactor([rgb[0]!, rgb[1]!, rgb[2]!, 0.25]);
        c.setAlphaMode('BLEND').setDoubleSided(true).setRoughnessFactor(0.1).setMetallicFactor(0);
        clear.set(m, c);
      }
      prim.setMaterial(c);
    }
    n.listChildren().forEach(visit);
  };
  const find = (n: Node) => (CLEAR.test(n.getName()) ? visit(n) : n.listChildren().forEach(find));
  doc.getRoot().listScenes()[0]!.listChildren().forEach(find);
}

function round(v: number) {
  return Math.round(v * 1e4) / 1e4; // 0.1 mm
}
