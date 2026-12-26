// Builds the Concept Bot 1 sample for the app from its exported CAD meshes ("built 1" JSON, millimetres, Z up, front
// is CAD −y; see docs/samples/README.md):
//   robot.glb    decimated model in the robot body frame; wheels, rollers and joints on their own nodes
//   robot.json   the Starter Bot's drivetrain (same wheels and motors) with this robot's wheel positions, size and mass,
//                plus the CAD's own joints (carousel, gate, turret, hood, lift, cradle) and its rollers
// There is no shell.json: balls inside it follow the CAD's ball path (packages/physics/src/carousel.ts).
// Usage: tsx --conditions=source scripts/build-concept-bot.ts <bot.json> <outDir>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, quantize, weld } from '@gltf-transform/functions';
import { findMotor, findServo, wheels as wheelParts } from '@bossingyourbot/parts-library';
import { migrateRobot, type Drivetrain, type Joint, type Roller } from '@bossingyourbot/protocol';
import { simplifyAbsolute } from '../src/mesh.js';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-concept-bot <bot.json> <outDir>');
/** Largest allowed surface deviation, and the smallest part kept (screws and nuts are invisible at sim scale), mm. */
const ERROR_MM = Number(process.env.VISUAL_ERROR_MM ?? 0.5);
const MIN_SIZE_MM = Number(process.env.MIN_SIZE_MM ?? 12);
/** Battery, shafts, compliant wheels, flywheel, screws and wiring: parts whose CAD carries no mass, kg. A guess. */
const UNWEIGHED = 1;
const BARE_METAL = '#b4bac1';

type V3 = [number, number, number];
interface Built {
  format: string;
  bodies: { path: string[]; shape: string; matrix: number[]; color?: string; grams?: number }[];
  shapes: Record<string, { positions: string; indices: string }>;
  /** axis: a point on it and its direction; limits in degrees, or mm for one that slides */
  joints: { name: string; slides: boolean; limits: [number, number] | null; axis: [V3, V3] }[];
}
const bot = JSON.parse(await readFile(input, 'utf8')) as Built;
if (bot.format !== 'built 1') throw new Error(`expected "built 1" meshes, got "${bot.format}"`);

const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'base64')).buffer;
const round = (v: number) => Math.round(v * 1e4) / 1e4;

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
/** Nodes that move, by the CAD joint each one turns or slides on. A child is listed after its parent. */
const MOVING: Record<string, { joint: string; parent?: string }> = {
  'joint:carousel': { joint: 'carousel' },
  'joint:gate': { joint: 'cradle_gate' },
  'joint:turret': { joint: 'turret' },
  'joint:hood': { joint: 'hood_angle', parent: 'joint:turret' },
  'joint:lift1': { joint: 'lift' },
  'joint:lift2': { joint: 'lift_2', parent: 'joint:lift1' },
  'joint:lift3': { joint: 'lift_3', parent: 'joint:lift2' },
  'joint:lift4': { joint: 'lift_4', parent: 'joint:lift3' },
  'joint:cradle': { joint: 'cradle_tip', parent: 'joint:lift4' },
  'roller:intakeLower': { joint: 'lower_spin' },
  'roller:intakeUpper': { joint: 'upper_spin' },
  'roller:feedRear': { joint: 'feed_rear_spin' },
  'roller:feedFront': { joint: 'feed_front_spin' },
  'roller:flywheel': { joint: 'flywheel', parent: 'joint:turret' },
};
const PARTS: [RegExp, string][] = [
  [/^(Carousel star|star_shaft|star_collar)$/, 'joint:carousel'],
  [/^Cradle gate$/, 'joint:gate'],
  [/^Moving hood$/, 'joint:hood'],
  [/^(fly_shaft|fly_a|fly_hub_.)$/, 'roller:flywheel'],
  [/^(Turret deck|Launcher side plate|Ball guide|Flywheel .*|fly_.*|hood_servo)$/, 'joint:turret'],
  [/^(runner_a|Lift stage plate 1|rail_b)$/, 'joint:lift1'],
  [/^(runner_b|Lift stage plate 2|rail_c)$/, 'joint:lift2'],
  [/^(runner_c|Lift stage plate 3|rail_d)$/, 'joint:lift3'],
  [/^(Cradle carriage|cradle_servo)$/, 'joint:lift4'],
  [/^FLOWER cradle$/, 'joint:cradle'],
  [/^lower_roller$/, 'roller:intakeLower'],
  [/^upper_roller$/, 'roller:intakeUpper'],
  [/^feed_rear$/, 'roller:feedRear'],
  [/^feed_front$/, 'roller:feedFront'],
];
/** The launcher's own pulleys, belt and hood pinion share their names with others, so they go by where they are. */
const onTurret = (part: string, [x, y, z]: V3) =>
  /^(Belt pulley|Timing belt|Servo pinion)$/.test(part) && z > 170 && Math.abs(x) < 75 && Math.abs(y) < 120;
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
  const prim = prims.get(b.shape)!;
  const m = b.matrix;
  const at = (r: number, c: number) => m[4 * c + r]!;
  const place = (v: number[]) =>
    [0, 1, 2].map((r) => at(r, 0) * v[0]! + at(r, 1) * v[1]! + at(r, 2) * v[2]! + at(r, 3)) as V3;
  const pos = prim.getAttribute('POSITION')!;
  const [lo, hi] = [pos.getMin([]), pos.getMax([])];
  const middle = place(lo.map((v, i) => (v + hi[i]!) / 2));
  const node =
    corner ??
    PARTS.find(([part]) => part.test(b.path[1]!))?.[1] ??
    (onTurret(b.path[1]!, middle) ? 'joint:turret' : 'body');
  const byColour = merged.get(node) ?? new Map<string, Mesh>();
  merged.set(node, byColour);
  const colour = b.color ?? BARE_METAL;
  const mesh = byColour.get(colour) ?? { positions: [], indices: [] };
  byColour.set(colour, mesh);
  const base = mesh.positions.length / 3;
  const box = wheelBox.get(node) ?? {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  };
  if (set === 'wheel') wheelBox.set(node, box);
  for (let i = 0; i < pos.getCount(); i++) {
    const p = place(pos.getElement(i, []));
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

// ---- joints and rollers, in the body frame
const cadJoint = (name: string) => {
  const j = bot.joints.find((x) => x.name === name);
  if (!j) throw new Error(`the CAD has no joint "${name}"`);
  const [[x, y, z], [ax, ay, az]] = j.axis;
  return { ...j, origin: toBody([x, y, z]).map(round) as V3, axis: [0 - ay, ax, az] as V3 };
};
const joints = Object.entries(MOVING)
  .filter(([node]) => node.startsWith('joint:'))
  .map(([node, { joint, parent }]): Joint => {
    const j = cadJoint(joint);
    // stages 2 to 4 are strung to the first, so they have its travel
    const limits = (j.limits ?? cadJoint('lift').limits!).map((v) =>
      round(j.slides ? v / 1000 : (v * Math.PI) / 180),
    ) as [number, number];
    return {
      id: node.slice(6),
      kind: j.slides ? 'prismatic' : 'revolute',
      parent: parent?.slice(6) ?? 'chassis',
      child: node.slice(6),
      origin: j.origin,
      axis: j.axis,
      limits: { value: limits, origin: 'cad' },
      source: 'manual',
    };
  });
const roller = (
  id: string,
  name: string,
  actuatorId: string,
  axisY: 1 | -1,
  size: { radius: number; halfLength: number },
  ratio: Roller['ratio'],
  inertia: number,
): Roller => {
  const [x, , z] = cadJoint(MOVING[`roller:${id}`]!.joint).origin;
  return {
    id,
    name,
    actuatorId,
    center: [x, 0, z],
    axis: [0, axisY, 0],
    radius: { value: size.radius, origin: 'cad' },
    halfLength: { value: size.halfLength, origin: 'cad' },
    ratio,
    inertia: { value: inertia, origin: 'estimated', note: 'UNVERIFIED: wheel and rotor masses guessed' },
    stiffness: { value: 1500, origin: 'estimated', note: 'unused: balls follow the CAD path (carousel.ts)' },
    friction: { value: 1, origin: 'estimated', note: 'unused: balls follow the CAD path (carousel.ts)' },
    grip: 'surface',
  };
};
const DIRECT: Roller['ratio'] = { value: 1, origin: 'cad', note: 'equal belt pulleys' };
const FEED: Roller['ratio'] = { value: 1.4, origin: 'cad', note: '42 mm to 30 mm belt pulleys' };
const small = { radius: 0.024, halfLength: 0.083 };
const rollers = [
  roller('intakeLower', 'Lower intake roller', 'intake', 1, small, DIRECT, 1e-4),
  roller('intakeUpper', 'Upper intake roller', 'intake', 1, { ...small, halfLength: 0.053 }, DIRECT, 1e-4),
  roller('feedRear', 'Rear feed roller', 'feed', -1, { ...small, halfLength: 0.008 }, FEED, 1e-4),
  roller('feedFront', 'Front feed roller', 'feed', 1, { ...small, halfLength: 0.008 }, FEED, 1e-4),
  roller('flywheel', 'Flywheel', 'launcher', 1, { radius: 0.048, halfLength: 0.016 }, DIRECT, 2.5e-4),
];
const motor = (id: string, model: string, zeroPower: 'BRAKE' | 'FLOAT') =>
  ({ id, kind: 'motor', model, hwName: id, direction: 'FORWARD', zeroPower }) as const;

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
const nodes = new Map<string, { node: Node; origin: V3 }>();
for (const [name, { joint, parent }] of Object.entries(MOVING)) {
  if (!merged.has(name)) throw new Error(`no parts for ${name}`);
  const up = parent ? nodes.get(parent)! : undefined;
  const { origin } = cadJoint(joint);
  const node = doc.createNode(name).setTranslation(origin.map((v, i) => v - (up?.origin[i] ?? 0)) as V3);
  (up?.node ?? scene).addChild(node);
  nodes.set(name, { node, origin });
}
for (const [key, byColour] of merged) {
  const wheel = placed.find((w) => w.key === key);
  const moving = nodes.get(key);
  const origin = wheel?.p ?? moving?.origin ?? [0, 0, 0];
  // quantize() moves the origin of a node that carries a mesh, so a joint's mesh goes on a node of its own
  const node: Node = moving
    ? doc.createNode(`${key} mesh`)
    : doc.createNode(wheel ? `wheel:${wheel.id}` : 'body').setTranslation(origin);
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
  (moving?.node ?? scene).addChild(node.setMesh(mesh));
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
    'Balls inside it follow the ball path in its CAD (packages/physics/src/carousel.ts).',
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
  groups: [starter.groups[0]!, ...joints.map((j) => ({ id: j.child, name: j.id, partIds: [] }))],
  joints,
  actuators: [
    ...starter.actuators.filter((x) => drive.wheels.some((w) => w.actuatorId === x.id)),
    motor('intake', 'gobilda-5203-2402-0019', 'BRAKE'),
    motor('feed', 'gobilda-5203-2402-0019', 'BRAKE'),
    motor('launcher', 'gobilda-5203-2402-0001', 'FLOAT'),
  ],
  rollers,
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
