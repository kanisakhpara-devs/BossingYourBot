// Builds the Concept Bot 1 sample for the app from its exported CAD meshes ("built 1" JSON, millimetres, Z up, front
// is CAD −y; see docs/samples/README.md):
//   robot.glb    decimated model in the robot body frame, wheels on their own nodes
//   robot.json   the Starter Bot's drivetrain (same wheels and motors) with this robot's wheel positions, size and mass
// There is no shell.json: its intake, carousel, turret and lift are not simulated, so game pieces meet its collision box.
// Usage: tsx --conditions=source scripts/build-concept-bot.ts <bot.json> <outDir>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, quantize, weld } from '@gltf-transform/functions';
import { findMotor, findServo, wheels as wheelParts } from '@bossingyourbot/parts-library';
import { migrateRobot, type Drivetrain } from '@bossingyourbot/protocol';
import { simplifyAbsolute } from '../src/mesh.js';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-concept-bot <bot.json> <outDir>');
/** Largest allowed surface deviation, and the smallest part kept (screws and nuts are invisible at sim scale), mm. */
const ERROR_MM = Number(process.env.VISUAL_ERROR_MM ?? 0.5);
const MIN_SIZE_MM = Number(process.env.MIN_SIZE_MM ?? 12);
/** Battery, shafts, compliant wheels, flywheel, screws and wiring: parts whose CAD carries no mass, kg. A guess. */
const UNWEIGHED = 1;
const BARE_METAL = '#b4bac1';

interface Built {
  format: string;
  bodies: { path: string[]; shape: string; matrix: number[]; color?: string; grams?: number }[];
  shapes: Record<string, { positions: string; indices: string }>;
}
const bot = JSON.parse(await readFile(input, 'utf8')) as Built;
if (bot.format !== 'built 1') throw new Error(`expected "built 1" meshes, got "${bot.format}"`);

const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'base64')).buffer;
const round = (v: number) => Math.round(v * 1e4) / 1e4;
type V3 = [number, number, number];

// ---- every shape once, simplified in millimetres
const shapes = new Document();
const buffer = shapes.createBuffer();
const prims = new Map<string, Primitive>();
for (const [id, s] of Object.entries(bot.shapes)) {
  const attr = (type: 'VEC3' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) =>
    shapes.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = shapes
    .createPrimitive()
    .setAttribute('POSITION', attr('VEC3', new Float32Array(bytes(s.positions))))
    .setIndices(attr('SCALAR', new Uint32Array(bytes(s.indices))));
  shapes.createMesh(id).addPrimitive(prim);
  prims.set(id, prim);
}
const size = new Map(
  [...prims].map(([id, p]) => {
    const pos = p.getAttribute('POSITION')!;
    const [min, max] = [pos.getMin([]), pos.getMax([])];
    return [id, Math.hypot(...max.map((v, i) => v - min[i]!))];
  }),
);
await shapes.transform(weld(), (d: Document) => simplifyAbsolute(d, ERROR_MM));

// ---- place every body, merged per moving node and colour, in the CAD frame
const WHEEL_SET = /^(wheel|hub|axle|gearx)_(fl|fr|rl|rr)$/; // these turn with the wheel
interface Mesh {
  positions: number[];
  indices: number[];
}
const merged = new Map<string, Map<string, Mesh>>(); // node → colour → mesh
const wheelBox = new Map<string, { min: V3; max: V3 }>();
const all = { min: [Infinity, Infinity, Infinity] as V3, max: [-Infinity, -Infinity, -Infinity] as V3 };
const grow = (b: { min: V3; max: V3 }, p: V3) => {
  for (const i of [0, 1, 2] as const) {
    b.min[i] = Math.min(b.min[i], p[i]);
    b.max[i] = Math.max(b.max[i], p[i]);
  }
};
let dropped = 0;
for (const b of bot.bodies) {
  if (size.get(b.shape)! < MIN_SIZE_MM) {
    dropped++;
    continue;
  }
  const [, set, corner] = WHEEL_SET.exec(b.path[1]!) ?? [];
  const node = corner ?? 'body';
  const byColour = merged.get(node) ?? new Map<string, Mesh>();
  merged.set(node, byColour);
  const colour = b.color ?? BARE_METAL;
  const mesh = byColour.get(colour) ?? { positions: [], indices: [] };
  byColour.set(colour, mesh);
  const prim = prims.get(b.shape)!;
  const m = b.matrix;
  const at = (r: number, c: number) => m[4 * c + r]!;
  const base = mesh.positions.length / 3;
  const pos = prim.getAttribute('POSITION')!;
  const box = wheelBox.get(node) ?? {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  };
  if (set === 'wheel') wheelBox.set(node, box);
  for (let i = 0; i < pos.getCount(); i++) {
    const v = pos.getElement(i, []);
    const p = [0, 1, 2].map((r) => at(r, 0) * v[0]! + at(r, 1) * v[1]! + at(r, 2) * v[2]! + at(r, 3)) as V3;
    grow(all, p);
    if (set === 'wheel') grow(box, p);
    mesh.positions.push(...p);
  }
  // a mirrored part would come out inside out
  const det =
    at(0, 0) * (at(1, 1) * at(2, 2) - at(1, 2) * at(2, 1)) -
    at(0, 1) * (at(1, 0) * at(2, 2) - at(1, 2) * at(2, 0)) +
    at(0, 2) * (at(1, 0) * at(2, 1) - at(1, 1) * at(2, 0));
  const idx = prim.getIndices()!;
  for (let i = 0; i < idx.getCount(); i += 3) {
    const [a, c, d] = [idx.getScalar(i), idx.getScalar(i + 1), idx.getScalar(i + 2)];
    mesh.indices.push(base + a, base + (det < 0 ? d : c), base + (det < 0 ? c : d));
  }
}

// ---- CAD (mm, front −y) → body (m, x forward, y left, origin on the floor under the middle of the wheels)
if (wheelBox.size !== 4) throw new Error(`expected 4 wheels, found ${wheelBox.size}`);
const wheels = [...wheelBox].map(([key, b]) => ({
  key,
  c: b.min.map((v, i) => (v + b.max[i]!) / 2) as V3,
  r: (b.max[2] - b.min[2]) / 2,
}));
const mean = (f: (w: (typeof wheels)[number]) => number) => wheels.reduce((s, w) => s + f(w), 0) / 4;
const radius = mean((w) => w.r);
const [midX, midY, floor] = [mean((w) => w.c[0]), mean((w) => w.c[1]), mean((w) => w.c[2]) - radius];
const toBody = ([x, y, z]: ArrayLike<number> & Iterable<number>): V3 => [
  (midY - y!) / 1000,
  (x! - midX) / 1000,
  (z! - floor) / 1000,
];
const placed = wheels.map((w) => {
  const p = toBody(w.c);
  return { key: w.key, p, id: `${p[0] > 0 ? 'front' : 'back'}${p[1] > 0 ? 'Left' : 'Right'}` };
});
if (new Set(placed.map((w) => w.id)).size !== 4) throw new Error('wheels are not in four corners');

// ---- robot.glb
const doc = new Document();
const out = doc.createBuffer();
const scene = doc.createScene();
const linear = (hex: string, i: number) => {
  const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const materials = new Map<string, ReturnType<Document['createMaterial']>>();
let triangles = 0;
for (const [key, byColour] of merged) {
  const wheel = placed.find((w) => w.key === key);
  const origin = wheel?.p ?? [0, 0, 0];
  const node: Node = doc.createNode(wheel ? `wheel:${wheel.id}` : 'body').setTranslation(origin);
  const mesh = doc.createMesh(node.getName());
  for (const [colour, { positions, indices }] of byColour) {
    const local = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 3)
      toBody(positions.slice(i, i + 3)).forEach((v, k) => (local[i + k] = v - origin[k]!));
    const material =
      materials.get(colour) ??
      doc
        .createMaterial(colour)
        .setBaseColorFactor([linear(colour, 0), linear(colour, 1), linear(colour, 2), 1])
        .setMetallicFactor(0.1)
        .setRoughnessFactor(0.6);
    materials.set(colour, material);
    mesh.addPrimitive(
      doc
        .createPrimitive()
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(local).setBuffer(out))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(out))
        .setMaterial(material),
    );
    triangles += indices.length / 3;
  }
  scene.addChild(node.setMesh(mesh));
}
await doc.transform(prune(), quantize());
const glb = await new NodeIO().registerExtensions(ALL_EXTENSIONS).writeBinary(doc);

// ---- robot.json, from the Starter Bot's
const starter = migrateRobot(
  JSON.parse(
    await readFile(
      fileURLToPath(
        new URL('../../../apps/web/public/samples/gobilda-mecanum-starterbot/robot.json', import.meta.url),
      ),
      'utf8',
    ),
  ),
);
const drive = starter.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;
const [a, b] = [toBody(all.min), toBody(all.max)];
const half = a.map((v, i) => Math.abs(b[i]! - v) / 2) as V3;
const center = a.map((v, i) => (v + b[i]!) / 2) as V3;
const weighed = bot.bodies.reduce((s, x) => s + (x.grams ?? 0), 0) / 1000;
const mass = round(
  weighed +
    7 * findMotor('gobilda-5203-2402-0019').mass.value +
    findMotor('gobilda-5203-2402-0001').mass.value +
    5 * findServo('gobilda-2000-0025-0002').mass.value +
    4 * wheelParts[0]!.mass.value +
    UNWEIGHED,
);
const est = <T>(value: T, note: string) => ({ value, origin: 'estimated' as const, note });
const robot = migrateRobot({
  ...starter,
  id: 'concept-bot-1',
  name: 'Concept Bot 1',
  notes:
    'An example robot designed by an AI, not built or tested. Built by packages/cad-import/scripts/build-concept-bot.ts. ' +
    'Only its drivetrain is simulated.',
  source: { kind: 'sample', ref: 'Concept Bot 1 CAD', importedAt: new Date().toISOString().slice(0, 10) },
  parts: [
    {
      ...starter.parts[0]!,
      cadName: 'Concept Bot 1',
      mass: est(
        mass,
        'UNVERIFIED: CAD volumes, listed motor and servo masses, and 1 kg for parts without one',
      ),
      com: est(center.map(round) as V3, 'centre of the bounding box'),
      inertia: est(
        [
          round((mass / 3) * (half[1] ** 2 + half[2] ** 2)),
          round((mass / 3) * (half[0] ** 2 + half[2] ** 2)),
          round((mass / 3) * (half[0] ** 2 + half[1] ** 2)),
          0,
          0,
          0,
        ],
        'solid box the size of the robot',
      ),
    },
  ],
  actuators: starter.actuators.filter((x) => drive.wheels.some((w) => w.actuatorId === x.id)),
  rollers: [],
  mechanisms: [
    {
      ...drive,
      wheels: drive.wheels.map((w) => {
        const { p } = placed.find((x) => x.id === w.id)!;
        return {
          ...w,
          position: [round(p[0]), round(p[1]), 0],
          radius: { value: round(radius / 1000), origin: 'cad' },
        };
      }),
    },
  ],
  collider: { halfExtents: half.map(round), center: center.map(round) },
});

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'robot.glb'), glb);
await writeFile(join(outDir, 'robot.json'), JSON.stringify(robot, null, 2) + '\n');
console.log(
  `robot.glb: ${dropped} tiny parts dropped, ${triangles} triangles, ${(glb.byteLength / 1e6).toFixed(1)} MB\n` +
    `size ${half.map((v) => (2 * v).toFixed(4)).join(' x ')} m, ${mass} kg (${weighed.toFixed(2)} from CAD), wheel radius ${radius.toFixed(1)} mm\n` +
    placed.map((w) => `${w.id} ${w.p.map((v) => v.toFixed(3)).join(', ')}`).join('; '),
);
