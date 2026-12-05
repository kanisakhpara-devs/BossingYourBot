// Builds the goBILDA Starter Bot sample for the app from the merged full-detail GLB (step-batches → step-to-glb →
// merge-glb):
//   apps/web/public/samples/gobilda-mecanum-starterbot/robot.glb    decimated model in the robot body frame
//   apps/web/public/samples/gobilda-mecanum-starterbot/robot.json   robot model (wheels and collider from the CAD)
// Usage: tsx --conditions=source scripts/build-sample-robot.ts <starterbot-full.glb> <outDir>
//
// CAD frame (goBILDA STEP): metres, Z up, wheel axles along CAD x, wheel centres at z = 0.
// Body frame: x forward, y left, z up, origin on the floor under the centre of the four wheels.
// ASSUMPTION (UNVERIFIED): the robot's front is CAD −y. Mecanum driving is symmetric, so only the model's
// facing and the chase camera depend on it. Override with FRONT=+y.
import { mkdir, writeFile } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import { NodeIO, getBounds, type Document, type Node, type mat4 } from '@gltf-transform/core';
import { dedup, join, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { migrateRobot, type Robot } from '@simbot/protocol';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-sample-robot <starterbot-full.glb> <outDir>');
const WHEEL = /^3625-0(001|100)-0104/; // goBILDA 104 mm mecanum wheels (left- and right-handed)
const ERROR = Number(process.env.VISUAL_ERROR ?? 0.03);
/** Parts smaller than this (bounding-box diagonal, m) are dropped: screws and nuts, invisible at sim scale. */
const MIN_SIZE = Number(process.env.MIN_SIZE ?? 0.012);
const front = process.env.FRONT === '+y' ? 1 : -1;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const doc = await io.read(input);
const scene = doc.getRoot().listScenes()[0]!;

// ---- collect every mesh node with its world matrix and, for wheel parts, which wheel it belongs to
type Item = { node: Node; world: mat4; wheel?: string };
const items: Item[] = [];
// occt bakes assembly placements into the meshes, so wheel parts are grouped by where they are: every part of
// one wheel lies within 0.1 m of the first part found, and the wheels are ≥ 0.25 m apart.
const seeds: { key: string; c: number[] }[] = [];
const centreOf = (n: Node) => {
  const b = getBounds(n);
  return [0, 1, 2].map((i) => (b.min[i]! + b.max[i]!) / 2);
};
let tiny = 0;
const visit = (n: Node, inWheel: boolean) => {
  const wheelPart = inWheel || WHEEL.test(n.getName());
  const b = n.getMesh() && getBounds(n);
  if (b && Math.hypot(...b.max.map((v, i) => v - b.min[i]!)) < MIN_SIZE) {
    n.setMesh(null);
    tiny++;
  }
  if (n.getMesh()) {
    let key: string | undefined;
    if (wheelPart) {
      const c = centreOf(n);
      const seed = seeds.find((s) => Math.hypot(...s.c.map((v, i) => v - c[i]!)) < 0.1);
      key = seed?.key ?? (seeds.push({ key: `w${seeds.length}`, c }), `w${seeds.length - 1}`);
    }
    items.push({ node: n, world: n.getWorldMatrix(), wheel: key });
  }
  n.listChildren().forEach((c) => visit(c, wheelPart));
};
scene.listChildren().forEach((n) => visit(n, false));

// wheel centres and radius from the union of each wheel's mesh bounds (CAD frame)
const boxes = new Map<string, { min: number[]; max: number[] }>();
for (const it of items) {
  if (!it.wheel) continue;
  const b = getBounds(it.node);
  const u = boxes.get(it.wheel) ?? { min: [...b.min], max: [...b.max] };
  for (let i = 0; i < 3; i++) {
    u.min[i] = Math.min(u.min[i]!, b.min[i]!);
    u.max[i] = Math.max(u.max[i]!, b.max[i]!);
  }
  boxes.set(it.wheel, u);
}
if (boxes.size !== 4) throw new Error(`expected 4 mecanum wheels, found ${boxes.size}`);
const wheelsCad = [...boxes].map(([key, b]) => ({
  key,
  c: [0, 1, 2].map((i) => (b.min[i]! + b.max[i]!) / 2) as [number, number, number],
  r: (b.max[2]! - b.min[2]!) / 2,
}));
const radius = wheelsCad.reduce((s, w) => s + w.r, 0) / 4;
const mid = [0, 1, 2].map((i) => wheelsCad.reduce((s, w) => s + w.c[i]!, 0) / 4);
const floorZ = mid[2]! - radius;

// CAD → body: body x = front·y_cad, body y = −front·x_cad (keeps the frame right-handed), body z = z_cad − floor.
// Column-major 4×4 like glTF.
const toBody: mat4 = [
  0,
  -front,
  0,
  0,
  front,
  0,
  0,
  0,
  0,
  0,
  1,
  0,
  -front * mid[1]!,
  front * mid[0]!,
  -floorZ,
  1,
];
const apply = (m: mat4, p: number[]) =>
  [0, 1, 2].map((i) => m[i]! * p[0]! + m[4 + i]! * p[1]! + m[8 + i]! * p[2]! + m[12 + i]!) as [
    number,
    number,
    number,
  ];
const mul = (a: mat4, b: mat4) => {
  const o: number[] = [];
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
      o[c * 4 + r] = s;
    }
  return o as unknown as mat4;
};
const translate = (t: number[]): mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0]!, t[1]!, t[2]!, 1];

// name the wheels by where they sit in the body frame
const wheels = wheelsCad.map((w) => {
  const p = apply(toBody, w.c);
  const id = `${p[0] > 0 ? 'front' : 'back'}${p[1] > 0 ? 'Left' : 'Right'}`;
  return { ...w, id, p };
});
if (new Set(wheels.map((w) => w.id)).size !== 4) throw new Error('wheels are not in four corners');

// ---- rebuild the tree: one "body" node plus a "wheel:<id>" node on each axle
const body = doc.createNode('body');
const wheelNodes = new Map(wheels.map((w) => [w.key, doc.createNode(`wheel:${w.id}`).setTranslation(w.p)]));
for (const it of items) {
  const parent = it.wheel ? wheelNodes.get(it.wheel)! : body;
  const local = it.wheel
    ? mul(translate(wheels.find((w) => w.key === it.wheel)!.p.map((v) => -v)), mul(toBody, it.world))
    : mul(toBody, it.world);
  it.node.listChildren().forEach((c) => it.node.removeChild(c));
  it.node.setMatrix(local);
  parent.addChild(it.node);
}
for (const n of scene.listChildren()) scene.removeChild(n);
scene.addChild(body);
wheelNodes.forEach((n) => scene.addChild(n));
// Instanced meshes (screws) would block join(); give every node its own copy.
for (const it of items) {
  const m = it.node.getMesh()!;
  if (m.listParents().filter((p) => p.propertyType === 'Node').length > 1) it.node.setMesh(m.clone());
}

const triangles = (d: Document) =>
  d
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const before = triangles(doc);
await doc.transform(
  prune(),
  stripNormals,
  weld(),
  simplify({ simplifier: MeshoptSimplifier, error: ERROR, ratio: 0 }),
);
await doc.transform(join(), dedup(), prune(), quantize());
const glb = await io.writeBinary(doc);
await mkdir(outDir, { recursive: true });
await writeFile(joinPath(outDir, 'robot.glb'), glb);
console.log(
  `robot.glb: ${tiny} tiny parts dropped, ${before} → ${triangles(doc)} triangles, ${(glb.byteLength / 1e6).toFixed(1)} MB`,
);

// ---- robot.json
const all = getBounds(scene);
const half = [0, 1, 2].map((i) => (all.max[i]! - all.min[i]!) / 2) as [number, number, number];
const center = [0, 1, 2].map((i) => (all.max[i]! + all.min[i]!) / 2) as [number, number, number];
const MASS = 10;
const cad = <T>(value: T, note?: string) => ({ value, origin: 'cad' as const, ...(note ? { note } : {}) });
const est = <T>(value: T, note?: string) => ({
  value,
  origin: 'estimated' as const,
  ...(note ? { note } : {}),
});
const box = (m: number, h: number[]) =>
  [
    (m / 3) * (h[1]! ** 2 + h[2]! ** 2),
    (m / 3) * (h[0]! ** 2 + h[2]! ** 2),
    (m / 3) * (h[0]! ** 2 + h[1]! ** 2),
    0,
    0,
    0,
  ] as [number, number, number, number, number, number];
const ROLLER: Record<string, number> = {
  frontLeft: -Math.PI / 4,
  backRight: -Math.PI / 4,
  frontRight: Math.PI / 4,
  backLeft: Math.PI / 4,
};
const ids = ['frontLeft', 'frontRight', 'backLeft', 'backRight'];
const robot: Robot = migrateRobot({
  schemaVersion: 1,
  id: 'gobilda-mecanum-starterbot',
  name: 'goBILDA FTC Starter Bot (mecanum)',
  notes:
    'Built from goBILDA kit 3200-2627-0004 STEP by packages/cad-import/scripts/build-sample-robot.ts. ' +
    'Mass is an estimate until someone weighs the robot.',
  source: {
    kind: 'sample',
    ref: 'goBILDA 3200-2627-0004 STEP',
    importedAt: new Date().toISOString().slice(0, 10),
  },
  parts: [
    {
      id: 'robot',
      name: 'Whole robot',
      cadName: '3200-2627-0004',
      mass: est(MASS, 'UNVERIFIED: weigh the robot'),
      com: est(center, 'centre of the bounding box'),
      inertia: est(box(MASS, half), 'solid box the size of the robot'),
      material: 'aluminium',
      groupId: 'chassis',
      pose: { p: [0, 0, 0], q: [0, 0, 0, 1] },
    },
  ],
  groups: [{ id: 'chassis', name: 'Chassis', partIds: ['robot'] }],
  joints: [],
  actuators: ids.map((id) => ({
    id,
    kind: 'motor',
    model: 'gobilda-5203-2402-0019',
    hwName: id,
    direction: id.endsWith('Left') ? 'REVERSE' : 'FORWARD',
    zeroPower: 'BRAKE',
  })),
  transmissions: [],
  mechanisms: [
    {
      id: 'drive',
      name: 'Drivetrain',
      partIds: [],
      source: 'auto',
      type: 'drivetrain',
      kind: 'mecanum',
      wheels: ids.map((id) => {
        const w = wheels.find((x) => x.id === id)!;
        return {
          id,
          partIds: [],
          position: [round(w.p[0]), round(w.p[1]), 0],
          // left-side motors are mirrored: positive shaft spins the wheel backwards (team code sets them REVERSE)
          forward: [id.endsWith('Left') ? -1 : 1, 0, 0],
          radius: cad(round(radius)),
          rollerAngle: ROLLER[id]!,
          actuatorId: id,
        };
      }),
      friction: est(0.9),
      rollerFriction: est(0.02),
    },
  ],
  sensors: [],
  collider: { halfExtents: half.map(round), center: center.map(round) },
});
await writeFile(joinPath(outDir, 'robot.json'), JSON.stringify(robot, null, 2) + '\n');
console.log('wheels (body frame):', wheels.map((w) => `${w.id} ${w.p.map((v) => v.toFixed(3))}`).join('; '));
console.log(
  `radius ${radius.toFixed(4)} m, collider half ${half.map((v) => v.toFixed(3))} centre ${center.map((v) => v.toFixed(3))}`,
);

function round(v: number) {
  return Math.round(v * 1e4) / 1e4;
}

/** See build-field.ts: CAD faces share no vertices until normals are dropped; three.js then flat-shades. */
function stripNormals(d: Document) {
  for (const m of d.getRoot().listMeshes())
    for (const p of m.listPrimitives()) p.setAttribute('NORMAL', null);
}
