// Builds the goBILDA Starter Bot sample for the app from the merged full-detail GLB (step-batches → step-to-glb →
// merge-glb):
//   apps/web/public/samples/gobilda-mecanum-starterbot/robot.glb    decimated model in the robot body frame
//   apps/web/public/samples/gobilda-mecanum-starterbot/robot.json   robot model (wheels and collider from the CAD)
//   apps/web/public/samples/gobilda-mecanum-starterbot/shell.json   ball-handling collision mesh (body frame)
// Usage: tsx --conditions=source scripts/build-sample-robot.ts <starterbot-full.glb> <outDir>
//
// CAD frame (goBILDA STEP): metres, Z up, wheel axles along CAD x, wheel centres at z = 0.
// Body frame: x forward, y left, z up, origin on the floor under the centre of the four wheels.
// ASSUMPTION (UNVERIFIED): the robot's front is CAD −y. Mecanum driving is symmetric, so only the model's
// facing and the chase camera depend on it. Override with FRONT=+y.
import { mkdir, writeFile } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import { NodeIO, getBounds, type Document, type Node, type mat4 } from '@gltf-transform/core';
import { dedup, join, prune, quantize, weld } from '@gltf-transform/functions';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { migrateRobot, type Robot } from '@bossingyourbot/protocol';
import { simplifyAbsolute, stripNormals } from '../src/mesh.js';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-sample-robot <starterbot-full.glb> <outDir>');
const WHEEL = /^3625-0(001|100)-0104/; // goBILDA 104 mm mecanum wheels (left- and right-handed)
/** Largest allowed surface deviation, metres. 0.5 mm keeps 8 mm shafts round and channel flanges straight. */
const ERROR = Number(process.env.VISUAL_ERROR_MM ?? 0.5) / 1000;
/** Parts smaller than this (bounding-box diagonal, m) are dropped: screws and nuts, invisible at sim scale. */
const MIN_SIZE = Number(process.env.MIN_SIZE ?? 0.012);
const front = process.env.FRONT === '+y' ? 1 : -1;
/** Collision shell for game pieces: coarser than the visual (3 mm) and without small parts (< 2 cm). */
const SHELL_ERROR = Number(process.env.SHELL_ERROR_MM ?? 3) / 1000;
const SHELL_MIN_SIZE = 0.02;
/**
 * Ramp G (the curved plate under the launcher wheel) keeps 0.5 mm: it runs one ball diameter from the wheel, so a
 * 3 mm sag would leave POLLEN short of the wheel.
 */
const SHELL_FINE = /_G[)]$/;
const SHELL_FINE_ERROR = 0.0005;
/**
 * Flat caps over the open back ends of the two side channels (body frame: x, y from-to, z from-to). The opening is
 * 43 mm wide, so a 71 mm POLLEN cannot go in, but a squashy simulated one wedged itself there.
 */
const SHELL_CAPS = [
  { x: -0.2035, y: [0.132, 0.182], z: [0.025, 0.076] },
  { x: -0.2035, y: [-0.182, -0.132], z: [0.025, 0.076] },
] as const;

/**
 * The ball-handling rollers, found by where they sit in the CAD (measured from the goBILDA STEP, CAD frame):
 * every part whose centre lies inside the roller's cylinder spins with it. Axis is a CAD axis letter.
 */
const ROLLERS = [
  // seven 48 mm compliant wheels (3613-4008-0048) on one shaft across the front, driven by the intake motor
  { id: 'intake', axis: 'x', c: [-0.009, -0.1855, 0.036], r: 0.024, half: 0.105 },
  // sixteen free-spinning Intake Rollers (3618-4008-0016) on a 264 mm shaft behind and below the intake: POLLEN
  // squash between it and the intake wheels on the way in (goBILDA assembly guide STEP 16)
  { id: 'intakeTube', axis: 'x', c: [0, -0.128, -0.0075], r: 0.009, half: 0.132 },
  // 72 mm compliant wheels (3613-0014-0072) on vertical axles at the front corners, one servo each
  { id: 'leftIntake', axis: 'z', c: [0.156, -0.224, -0.013], r: 0.036, half: 0.012 },
  { id: 'rightIntake', axis: 'z', c: [-0.156, -0.224, -0.013], r: 0.036, half: 0.012 },
  // the windmill: four Small Gridplate A blades (96 × 40 mm) on the hub of an upside-down 25-2 servo (assembly guide
  // STEPS 58-59). The cylinder covers the blades, their screws and the hub; the blades' own shape is in WINDMILL.
  { id: 'windmill', axis: 'z', c: [-0.068, -0.04, 0.06], r: 0.06, half: 0.025 },
  // 96 mm wheel (3626-0014-0096) on the launcher motor shaft
  { id: 'launcher', axis: 'x', c: [-0.005, 0.04, 0.12], r: 0.048, half: 0.013 },
] as const;
const AX = { x: 0, y: 1, z: 2 } as const;
/**
 * Windmill blade geometry, measured from the CAD: each plate sits 22 mm off the axle and runs from 20 mm behind it
 * to 76 mm out, over CAD z 0.032-0.072 (blade centre 0.052, ±0.020).
 */
const WINDMILL = { centreZ: 0.052, half: 0.02, offset: 0.022, from: -0.02, to: 0.076 };
const rollerOf = (c: number[]) =>
  ROLLERS.find((r) => {
    const a = AX[r.axis];
    const radial = [0, 1, 2].filter((i) => i !== a).map((i) => c[i]! - r.c[i]!);
    return Math.abs(c[a]! - r.c[a]!) <= r.half + 0.002 && Math.hypot(...radial) <= r.r + 0.002;
  })?.id;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(input);
const scene = doc.getRoot().listScenes()[0]!;

// ---- collect every mesh node with its world matrix and, for wheel parts, which wheel it belongs to
type Item = { node: Node; world: mat4; wheel?: string; roller?: (typeof ROLLERS)[number]['id'] };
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
    items.push({
      node: n,
      world: n.getWorldMatrix(),
      wheel: key,
      roller: key ? undefined : rollerOf(centreOf(n)),
    });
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
const rollerAt = new Map(ROLLERS.map((r) => [r.id, apply(toBody, [...r.c])]));
const rollerNodes = new Map(
  ROLLERS.map((r) => [r.id, doc.createNode(`roller:${r.id}`).setTranslation(rollerAt.get(r.id)!)]),
);
const counts = new Map<(typeof ROLLERS)[number]['id'], number>();
for (const it of items) {
  if (it.roller) counts.set(it.roller, (counts.get(it.roller) ?? 0) + 1);
  const parent = it.wheel ? wheelNodes.get(it.wheel)! : it.roller ? rollerNodes.get(it.roller)! : body;
  const origin = it.wheel
    ? wheels.find((w) => w.key === it.wheel)!.p
    : it.roller
      ? rollerAt.get(it.roller)!
      : undefined;
  const local = origin ? mul(translate(origin.map((v) => -v)), mul(toBody, it.world)) : mul(toBody, it.world);
  it.node.listChildren().forEach((c) => it.node.removeChild(c));
  it.node.setMatrix(local);
  parent.addChild(it.node);
}
for (const n of scene.listChildren()) scene.removeChild(n);
scene.addChild(body);
wheelNodes.forEach((n) => scene.addChild(n));
rollerNodes.forEach((n) => scene.addChild(n));
console.log('roller parts:', ROLLERS.map((r) => `${r.id} ${counts.get(r.id) ?? 0}`).join(', '));
for (const r of ROLLERS) if (!counts.get(r.id)) throw new Error(`no CAD parts found for roller ${r.id}`);
// Instanced meshes (screws) would block join(); give every node its own copy.
for (const it of items) {
  const m = it.node.getMesh()!;
  if (m.listParents().filter((p) => p.propertyType === 'Node').length > 1) it.node.setMesh(m.clone());
}

// ---- shell.json: body parts only (no wheels, no rollers), world-baked into the body frame
const shellPositions: number[] = [];
const shellIndices: number[] = [];
{
  const shellDoc = await io.read(input); // fresh copy, simplified harder than the visual
  const keep: { node: Node; world: mat4 }[] = [];
  const walk = (n: Node, inWheel: boolean) => {
    const w = inWheel || WHEEL.test(n.getName());
    const b = n.getMesh() && getBounds(n);
    if (
      b &&
      !w &&
      Math.hypot(...b.max.map((v, i) => v - b.min[i]!)) >= SHELL_MIN_SIZE &&
      !rollerOf(centreOf(n))
    )
      keep.push({ node: n, world: mul(toBody, n.getWorldMatrix()) });
    n.listChildren().forEach((c) => walk(c, w));
  };
  shellDoc
    .getRoot()
    .listScenes()[0]!
    .listChildren()
    .forEach((n) => walk(n, false));
  const fineDoc = await io.read(input);
  const allNodes = shellDoc.getRoot().listNodes();
  const fineNodes = fineDoc.getRoot().listNodes();
  await shellDoc.transform(stripNormals, weld(), (d: Document) => simplifyAbsolute(d, SHELL_ERROR));
  await fineDoc.transform(stripNormals, weld(), (d: Document) => simplifyAbsolute(d, SHELL_FINE_ERROR));
  for (const { node, world } of keep)
    for (const p of (SHELL_FINE.test(node.getName()) ? fineNodes[allNodes.indexOf(node)]! : node)
      .getMesh()
      ?.listPrimitives() ?? []) {
      const pos = p.getAttribute('POSITION');
      const idx = p.getIndices();
      if (!pos || !idx) continue;
      const base = shellPositions.length / 3;
      const v = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++)
        shellPositions.push(...apply(world, pos.getElement(i, v)).map(round));
      for (let i = 0; i < idx.getCount(); i++) shellIndices.push(base + idx.getScalar(i));
    }
  for (const { x, y, z } of SHELL_CAPS) {
    const base = shellPositions.length / 3;
    shellPositions.push(x, y[0], z[0], x, y[1], z[0], x, y[1], z[1], x, y[0], z[1]);
    shellIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  await mkdir(outDir, { recursive: true });
  const json = JSON.stringify({
    source: 'goBILDA 3200-2627-0004 STEP, see docs/samples/README.md',
    positions: shellPositions,
    indices: shellIndices,
  });
  await writeFile(joinPath(outDir, 'shell.json'), json);
  console.log(`shell.json: ${shellIndices.length / 3} triangles, ${(json.length / 1e6).toFixed(2)} MB`);
}

const triangles = (d: Document) =>
  d
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const before = triangles(doc);
await doc.transform(prune(), stripNormals, weld(), (d: Document) => simplifyAbsolute(d, ERROR));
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
const HW: Record<string, string> = {
  frontLeft: 'left_front_drive',
  frontRight: 'right_front_drive',
  backLeft: 'left_back_drive',
  backRight: 'right_back_drive',
};
/**
 * Per-roller numbers the CAD does not give. sign flips the axle so that positive power (after the code's
 * setDirection) moves game pieces the way goBILDA's code intends: into the robot, towards the launcher, out.
 * The signs are set by the sim test in packages/physics (a ball must go in with positive power).
 */
const ROLLER_SPEC: Record<
  (typeof ROLLERS)[number]['id'],
  { name: string; ratio: ReturnType<typeof cad>; inertia: number; stiffness: number; sign: number }
> = {
  intake: {
    name: 'Intake roller',
    // 100-tooth gear on the motor (2302-0014-0100, 80 mm across in the CAD) drives a 20-tooth gear on the roller
    ratio: cad(5, '100T (2302-0014-0100) to 20T (2303-4008-0020), from part numbers and CAD gear sizes'),
    inertia: 1.3e-4,
    stiffness: 1500,
    sign: Number(process.env.SIGN_INTAKE ?? 1),
  },
  // soft: the POLLEN squashes against it on the way in (tuned, see PHYSICS_MODEL.md §Rollers)
  intakeTube: {
    name: 'Intake roller tube (free)',
    ratio: cad(1, 'free-spinning'),
    inertia: 2e-6,
    stiffness: 300,
    sign: 1,
  },
  leftIntake: {
    name: 'Left corner wheel',
    ratio: cad(1, 'direct on the servo'),
    inertia: 3e-5,
    stiffness: 1500,
    sign: Number(process.env.SIGN_CORNER ?? 1),
  },
  rightIntake: {
    name: 'Right corner wheel',
    ratio: cad(1, 'direct on the servo'),
    inertia: 3e-5,
    stiffness: 1500,
    sign: Number(process.env.SIGN_CORNER ?? 1),
  },
  windmill: {
    name: 'Windmill',
    ratio: cad(1, 'direct on the servo'),
    inertia: 2e-5,
    stiffness: 1500,
    // −1: positive power must sweep POLLEN back to the launcher (the servo hangs upside down; sim-checked)
    sign: Number(process.env.SIGN_WINDMILL ?? -1),
  },
  launcher: {
    name: 'Launcher wheel',
    ratio: cad(1, 'on the motor shaft'),
    inertia: 1.1e-4,
    stiffness: 3000,
    sign: Number(process.env.SIGN_LAUNCHER ?? 1),
  },
};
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
  // Hardware names and directions as in goBILDA's BioBuzzStarterbotTeleopMecanum.java (MIT), so their code runs
  // unchanged once the Java bridge exists.
  actuators: [
    ...ids.map((id) => ({
      id,
      kind: 'motor',
      model: 'gobilda-5203-2402-0019',
      hwName: HW[id]!,
      direction: id.endsWith('Left') ? 'REVERSE' : 'FORWARD',
      zeroPower: 'BRAKE',
    })),
    {
      id: 'intake',
      kind: 'motor',
      model: 'gobilda-5203-2402-0051',
      hwName: 'intake',
      direction: 'FORWARD',
      zeroPower: 'BRAKE',
    },
    // The STEP shows a 19.2:1 motor here, but goBILDA's code expects 28 ticks/rev and 2678 RPM at 1250 ticks/s,
    // which only the 1:1 (6000 RPM) motor gives. The code wins: see docs/QUESTIONS.md.
    {
      id: 'launcher',
      kind: 'motor',
      model: 'gobilda-5203-2402-0001',
      hwName: 'launcher',
      direction: 'FORWARD',
      zeroPower: 'BRAKE',
    },
    ...(
      [
        ['leftIntake', 'left_intake_servo', 'gobilda-2000-0025-0003', 'FORWARD'],
        ['rightIntake', 'right_intake_servo', 'gobilda-2000-0025-0003', 'REVERSE'],
        ['windmill', 'windmillServo', 'gobilda-2000-0025-0002', 'REVERSE'],
      ] as const
    ).map(([id, hwName, model, direction]) => ({
      id,
      kind: 'servo',
      model,
      hwName,
      mode: 'continuous',
      rangeRad: (300 * Math.PI) / 180,
      pwm: [500, 2500],
      direction,
    })),
  ],
  rollers: ROLLERS.map((r) => {
    const spec = ROLLER_SPEC[r.id];
    const axisCad = [0, 0, 0];
    axisCad[AX[r.axis]] = 1;
    const axis = apply(toBody, axisCad)
      .map((v, i) => v - apply(toBody, [0, 0, 0])[i]!)
      .map(round) as [number, number, number];
    return {
      id: r.id,
      name: spec.name,
      actuatorId: r.id === 'intakeTube' ? undefined : r.id,
      center: (r.id === 'windmill'
        ? apply(toBody, [r.c[0], r.c[1], WINDMILL.centreZ])
        : rollerAt.get(r.id)!
      ).map(round) as [number, number, number],
      axis: axis.map((v) => v * spec.sign) as [number, number, number],
      radius:
        r.id === 'launcher'
          ? est(
              r.r + 0.002,
              'UNVERIFIED: 96 mm tread (CAD) + 2 mm squeeze. CAD leaves ramp G one 71 mm POLLEN from the wheel, but G ' +
                'is hand-bent (assembly guide STEP 54); tuned so the windmill hands POLLEN to the wheel',
            )
          : cad(r.id === 'windmill' ? round(Math.hypot(WINDMILL.to, WINDMILL.offset)) : r.r),
      halfLength: cad(r.id === 'windmill' ? WINDMILL.half : r.half),
      ratio: spec.ratio,
      inertia: est(spec.inertia, 'UNVERIFIED: wheel mass guessed, actuator rotor inertia guessed'),
      stiffness: est(spec.stiffness, 'UNVERIFIED: squeeze test (newtons per mm of squash)'),
      friction:
        r.id === 'intake'
          ? est(
              14,
              'UNVERIFIED: fin push limit as a multiple of the squash force; tuned so POLLEN go in off the floor',
            )
          : r.id === 'windmill'
            ? est(0.3, 'UNVERIFIED: polycarbonate blade on a polyethylene ball')
            : est(0.9, 'UNVERIFIED: rubber tread on a plastic ball'),
      // GripForce Gecko wheels and the windmill have fins; the launcher wheel and the free tube are smooth
      grip: ['intake', 'leftIntake', 'rightIntake'].includes(r.id) ? 'paddle' : 'surface',
      // blade 0 along body +x; a plate along CAD +x (body +y) sits on its −(axis × d) side, so the offset is negative
      // for the CAD axis and flips with the sign
      ...(r.id === 'windmill'
        ? { blades: { count: 4, offset: -WINDMILL.offset * spec.sign, from: WINDMILL.from, to: WINDMILL.to } }
        : {}),
    };
  }),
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
