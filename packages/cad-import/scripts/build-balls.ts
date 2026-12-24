// Takes one POLLEN and one NECTAR out of the cached full-detail field CAD, holes and all, for the app to draw:
//   apps/web/public/fields/biobuzz/balls.glb   nodes "pollen" and "nectar", centred on the origin, metres
// Also prints what the CAD says about the real balls; PIECE in packages/physics/src/sim.ts uses these numbers.
// Usage: tsx --conditions=source scripts/build-balls.ts <biobuzz-full.glb> <outDir>
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Document, NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { quantize, weld } from '@gltf-transform/functions';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

type V = [number, number, number];
const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-balls <biobuzz-full.glb> <outDir>');
/** Polyethylene, kg/m³ (LDPE 0.92 to HDPE 0.96 g/cm³). */
const DENSITY = 940;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const cad = await io.read(input);
const out = new Document();
const buffer = out.createBuffer();
const scene = out.createScene();
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const prims = (n: Node): Primitive[] => [
  ...(n.getMesh()?.listPrimitives() ?? []),
  ...n.listChildren().flatMap(prims),
];

for (const [name, want] of [
  ['pollen', /Pollen/],
  ['nectar', /Blue Nectar/],
] as const) {
  const node = cad
    .getRoot()
    .listNodes()
    .find((n) => want.test(n.getName()));
  if (!node) throw new Error(`no ${name} in ${input}`);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const p of prims(node)) {
    const base = pos.length / 3;
    const [a, n, ix] = [p.getAttribute('POSITION')!, p.getAttribute('NORMAL')!, p.getIndices()!];
    for (let i = 0; i < a.getCount(); i++) {
      pos.push(...a.getElement(i, [0, 0, 0]));
      nor.push(...n.getElement(i, [0, 0, 0]));
    }
    for (let i = 0; i < ix.getCount(); i++) idx.push(base + ix.getScalar(i));
  }
  for (const k of [0, 1, 2]) {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = k; i < pos.length; i += 3) [lo, hi] = [Math.min(lo, pos[i]!), Math.max(hi, pos[i]!)];
    for (let i = k; i < pos.length; i += 3) pos[i]! -= (lo + hi) / 2;
  }
  // volume and moment of inertia of the plastic, as signed tetrahedra from the centre
  const at = (i: number) => pos.slice(3 * i, 3 * i + 3) as V;
  let [vol, polar, R] = [0, 0, 0];
  for (let i = 0; i < pos.length / 3; i++) R = Math.max(R, Math.hypot(...at(i)));
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [at(idx[i]!), at(idx[i + 1]!), at(idx[i + 2]!)];
    const v = dot(a, cross(b, c)) / 6;
    const s: V = [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]];
    vol += v;
    polar += (v / 20) * (dot(a, a) + dot(b, b) + dot(c, c) + dot(s, s));
  }
  console.log(
    `${name}: radius ${(R * 1000).toFixed(1)} mm, plastic ${(vol * 1e6).toFixed(1)} cm³ = ${(vol * DENSITY * 1000).toFixed(1)} g, inertia ${((polar * 2) / 3 / (vol * R * R)).toFixed(3)} m r², ${idx.length / 3} triangles`,
  );
  const prim = out
    .createPrimitive()
    .setAttribute(
      'POSITION',
      out.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer),
    )
    .setAttribute(
      'NORMAL',
      out.createAccessor().setType('VEC3').setArray(new Float32Array(nor)).setBuffer(buffer),
    )
    .setIndices(out.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer));
  scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)));
}
// normals only: quantized positions would hide a scale on the node, which the app's instancing would lose
await out.transform(weld(), quantize({ pattern: /^NORMAL$/ }));
const glb = await io.writeBinary(out);
await writeFile(join(outDir, 'balls.glb'), glb);
console.log(`balls.glb: ${(glb.byteLength / 1e6).toFixed(2)} MB`);
