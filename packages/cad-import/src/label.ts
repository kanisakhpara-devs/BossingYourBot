// What a person marks in the labelling tool, and how that becomes robot.json. No files and no 3D library in here, so
// the tool's page and the pack builder share it. CAD positions are in metres in the CAD's own axes.
import { findMotor, motors, servos, wheels as wheelParts } from '@bossingyourbot/parts-library';
import { Control, migrateRobot, type Robot, type Vec3 } from '@bossingyourbot/protocol';

export interface PartBox {
  name: string;
  min: Vec3;
  max: Vec3;
}

export const AXES = ['+x', '-x', '+y', '-y', '+z', '-z'] as const;
export type AxisName = (typeof AXES)[number];
export const DRIVES = ['mecanum', 'traction', 'omni', 'xdrive', 'swerve'] as const;

/** A motor or servo as the team's code sees it. */
export interface Drive {
  model: string;
  hwName: string;
  /** Their code calls setDirection(REVERSE). */
  reversed: boolean;
  /** Turns of the motor for one turn of what it drives. */
  ratio: number;
}
export interface WheelLabel {
  id: string;
  parts: number[];
  /** m. Typed in, because the rollers of a mecanum wheel do not fill the box around it. */
  diameter: number;
  motor: Drive;
  /** Swerve: everything that turns with the wheel, and the servo that turns it. */
  steer?: { parts: number[]; servo: Drive };
}
/** Which way something points or moves: a robot direction, leaned over by `tilt` degrees. */
export interface Direction {
  along: 'up' | 'front' | 'left';
  tilt: number;
}
export interface MovingLabel {
  id: string;
  name: string;
  kind: 'slide' | 'turn';
  /** What it is mounted on: 'chassis' or another moving part. */
  on: string;
  parts: number[];
  direction: Direction;
  /** Turning parts: a point on the axle, CAD metres. */
  axle: Vec3;
  /** How far it goes from where the CAD shows it: m, or degrees. */
  min: number;
  max: number;
  motor: Drive;
  /** How many of these motors work together on it. */
  motors: number;
  /** Slides: pulley or spool diameter (m), and how many stages one string shares its travel between. */
  pulley: number;
  stages: number;
  /** kg it lifts, itself included. */
  mass: number;
}
export interface RollerLabel {
  id: string;
  name: string;
  on: string;
  parts: number[];
  direction: Direction;
  use: 'intake' | 'roller' | 'launcher';
  /** Undefined: it spins freely. */
  motor?: Drive;
  /** It turns the other way than the tool guessed. */
  flip: boolean;
}
export interface GrabLabel {
  id: string;
  name: string;
  on: string;
  /** CAD metres. */
  center: Vec3;
  radius: number;
  takes: ('pollen' | 'nectar')[];
}
export interface Labels {
  id: string;
  name: string;
  notes: string;
  up: AxisName;
  front: AxisName;
  /** kg, with battery. */
  mass: number;
  drive: (typeof DRIVES)[number];
  wheels: WheelLabel[];
  moving: MovingLabel[];
  rollers: RollerLabel[];
  grabs: GrabLabel[];
  controls: Control[];
  /** Where the balls it starts with sit, CAD metres. */
  preload: Vec3[];
}

export const emptyLabels = (id: string, name: string): Labels => ({
  id,
  name,
  notes: '',
  up: '+z',
  front: '+y',
  mass: 12,
  drive: 'mecanum',
  wheels: [],
  moving: [],
  rollers: [],
  grabs: [],
  controls: [],
  preload: [],
});

const round = (v: number, places = 4) => Number(v.toFixed(places)) + 0; // + 0 turns -0 into 0
const vec = (a: AxisName): Vec3 => {
  const v: Vec3 = [0, 0, 0];
  v['xyz'.indexOf(a[1]!)] = a[0] === '-' ? -1 : 1;
  return v;
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export interface Box {
  min: Vec3;
  max: Vec3;
}
/** The box round some parts, or undefined for none. */
export function boxOf(boxes: Box[]): Box | undefined {
  if (!boxes.length) return undefined;
  const pick = (f: typeof Math.min, k: 'min' | 'max') =>
    [0, 1, 2].map((i) => f(...boxes.map((b) => b[k][i]!))) as Vec3;
  return { min: pick(Math.min, 'min'), max: pick(Math.max, 'max') };
}
export const centre = (b: Box): Vec3 => b.min.map((v, i) => (v + b.max[i]!) / 2) as Vec3;
const size = (b: Box): Vec3 => b.max.map((v, i) => v - b.min[i]!) as Vec3;

/** CAD axes → robot axes (x forward, y left, z up), origin on the floor between the wheels. */
export interface Frame {
  /** Rows: the robot's forward, left and up in CAD axes. */
  axes: [Vec3, Vec3, Vec3];
  origin: Vec3;
}
export const toBody = (f: Frame, p: Vec3): Vec3 => {
  const d = p.map((v, i) => v - f.origin[i]!) as Vec3;
  return f.axes.map((a) => dot(a, d)) as Vec3;
};
export function boxToBody(f: Frame, b: Box): Box {
  const [p, q] = [toBody(f, b.min), toBody(f, b.max)];
  return {
    min: p.map((v, i) => Math.min(v, q[i]!)) as Vec3,
    max: p.map((v, i) => Math.max(v, q[i]!)) as Vec3,
  };
}

export function frameOf(labels: Pick<Labels, 'up' | 'front' | 'wheels'>, parts: PartBox[]): Frame {
  const [front, up] = [vec(labels.front), vec(labels.up)];
  const axes: Frame['axes'] = [front, cross(up, front), up];
  const flat = { axes, origin: [0, 0, 0] as Vec3 };
  const on = labels.wheels.flatMap((w) => {
    const b = boxOf(w.parts.map((i) => boxToBody(flat, parts[i]!)));
    return b ? [{ mid: centre(b), radius: w.diameter / 2 }] : [];
  });
  const body: Vec3 = [0, 0, 0];
  if (on.length) {
    // each wheel counts once, so a wheel with more parts does not pull the middle to its side
    body[0] = on.reduce((s, w) => s + w.mid[0], 0) / on.length;
    body[1] = on.reduce((s, w) => s + w.mid[1], 0) / on.length;
    body[2] = Math.min(...on.map((w) => w.mid[2] - w.radius));
  } else {
    const all = boxOf(parts.map((p) => boxToBody(flat, p)));
    if (all) [body[0], body[1], body[2]] = [centre(all)[0], centre(all)[1], all.min[2]];
  }
  const origin = [0, 1, 2].map((i) => axes.reduce((s, a, k) => s + a[i]! * body[k]!, 0)) as Vec3;
  return { axes, origin };
}

/** Up leans to the front, front leans up, and left leans up. */
export function directionOf({ along, tilt }: Direction): Vec3 {
  const [c, s] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
  const v: Vec3 = along === 'up' ? [s, 0, c] : along === 'front' ? [c, 0, s] : [0, c, s];
  return v.map((x) => round(x, 6)) as Vec3;
}

/** Joint travel (rad or m) for each radian of the motor. */
export const perRad = (m: MovingLabel) =>
  m.kind === 'turn' ? 1 / m.motor.ratio : m.pulley / 2 / m.motor.ratio / m.stages;

/** Joint limits in rad or m, always with the CAD's own position (0) inside. */
export const limitsOf = (m: MovingLabel): [number, number] => {
  const k = m.kind === 'turn' ? Math.PI / 180 : 1;
  return [round(Math.min(m.min, 0) * k), round(Math.max(m.max, 0) * k)];
};

/** Everything that is still missing, in the words the tool uses. */
export function labelProblems(l: Labels, parts: PartBox[]): string[] {
  const out: string[] = [];
  if (!l.name.trim()) out.push('Give the robot a name.');
  if (l.up[1] === l.front[1]) out.push('Up and front cannot be along the same line.');
  if (!(l.mass > 0)) out.push('Enter the robot’s weight.');
  if (l.wheels.length < (l.drive === 'mecanum' || l.drive === 'xdrive' ? 4 : 2))
    out.push(`Mark the wheels: ${l.wheels.length} so far.`);
  if ((l.drive === 'mecanum' || l.drive === 'xdrive') && l.wheels.length > 4)
    out.push('This drivetrain has exactly four wheels.');
  const names = new Map<string, string>();
  const drive = (d: Drive | undefined, what: string) => {
    if (!d) return;
    if (!d.hwName.trim()) out.push(`${what}: enter the motor’s name in the team’s code.`);
    if (!(d.ratio > 0)) out.push(`${what}: the gear ratio must be above 0.`);
    // tank drives often put two wheels on one motor, so a shared name is fine between wheels only
    const kind = /^Wheel/.test(what) ? 'wheel' : what;
    const other = names.get(d.hwName);
    if (other && !(other === 'wheel' && kind === 'wheel' && l.drive === 'traction'))
      out.push(`Two motors are called "${d.hwName}".`);
    names.set(d.hwName, kind);
  };
  const has = (ids: number[], what: string) => {
    if (!ids.some((i) => parts[i])) out.push(`${what} has no parts.`);
  };
  l.wheels.forEach((w, i) => {
    has(w.parts, `Wheel ${i + 1}`);
    drive(w.motor, `Wheel ${i + 1}`);
    if (!(w.diameter > 0)) out.push(`Wheel ${i + 1}: enter its diameter.`);
    if (l.drive !== 'swerve') return;
    if (!w.steer) out.push(`Wheel ${i + 1} needs steering.`);
    else drive(w.steer.servo, `Steering of wheel ${i + 1}`);
  });
  for (const m of l.moving) {
    has(m.parts, m.name);
    drive(m.motor, m.name);
    const [lo, hi] = limitsOf(m);
    if (lo === hi) out.push(`${m.name} has nowhere to go: set its limits.`);
    if (m.kind === 'slide' && !(m.pulley > 0)) out.push(`${m.name}: enter the pulley’s diameter.`);
    if (!(m.stages >= 1) || !(m.motors >= 1)) out.push(`${m.name}: stages and motors must be 1 or more.`);
  }
  for (const r of l.rollers) {
    has(r.parts, r.name);
    drive(r.motor, r.name);
  }
  const used = new Map<number, string>();
  for (const [what, ids] of [
    ...l.wheels.map((w, i) => [`Wheel ${i + 1}`, w.parts] as const),
    ...l.wheels.map((w, i) => [`Steering of wheel ${i + 1}`, w.steer?.parts ?? []] as const),
    ...l.moving.map((m) => [m.name, m.parts] as const),
    ...l.rollers.map((r) => [r.name, r.parts] as const),
  ])
    for (const p of ids) {
      const other = used.get(p);
      if (other && other !== what) out.push(`"${parts[p]?.name}" is in both ${other} and ${what}.`);
      used.set(p, what);
    }
  return [...new Set(out)];
}

const cad = <T>(value: T) => ({ value, origin: 'cad' as const });
const est = <T>(value: T, note: string) => ({ value, origin: 'estimated' as const, note });

/** How each kind of roller treats a ball; the numbers are the Starter Bot's (build-sample-robot.ts). */
const ROLLER = {
  intake: { stiffness: 1500, friction: 14, grip: 'paddle' as const },
  roller: { stiffness: 1500, friction: 0.9, grip: 'surface' as const },
  launcher: { stiffness: 15000, friction: 0.9, grip: 'surface' as const },
};

/** One node of robot.glb: the parts in it, which node it hangs under, and where its own origin is (body frame). */
export interface PackNode {
  name: string;
  parent?: string;
  origin: Vec3;
  parts: number[];
}

/** Labels → robot.json and how to cut up the model. Throws if labelProblems() has anything to say. */
export function buildRobot(
  l: Labels,
  parts: PartBox[],
  today: string,
): { robot: Robot; frame: Frame; nodes: PackNode[] } {
  const problems = labelProblems(l, parts);
  if (problems.length) throw new Error(problems.join('\n'));
  const frame = frameOf(l, parts);
  const boxes = parts.map((p) => boxToBody(frame, p));
  const box = (ids: number[]) => boxOf(ids.map((i) => boxes[i]!))!;

  const actuators = new Map<string, object>();
  const addDrive = (d: Drive) => {
    const direction = d.reversed ? 'REVERSE' : 'FORWARD';
    const servo = servos.some((s) => s.id === d.model);
    actuators.set(d.hwName, {
      id: d.hwName,
      hwName: d.hwName,
      model: d.model,
      direction,
      ...(servo
        ? { kind: 'servo', mode: 'continuous', rangeRad: (300 * Math.PI) / 180, pwm: [500, 2500] }
        : { kind: 'motor', zeroPower: 'BRAKE' }),
    });
    return d.hwName;
  };
  const transmissions: object[] = [];
  const joints: object[] = [];
  const nodes: PackNode[] = [];

  const wheels = l.wheels.map((w, i) => {
    const id = `wheel${i + 1}`;
    const b = box(w.parts);
    const c = centre(b);
    const s = size(b);
    const actuatorId = addDrive(w.motor);
    const transmissionId = `${id}Gears`;
    transmissions.push({
      id: transmissionId,
      from: actuatorId,
      stages: [{ kind: 'gear', ratio: w.motor.ratio, efficiency: w.motor.ratio === 1 ? 1 : 0.95 }],
    });
    // Forward for the robot. The team's setDirection already makes positive power drive forward.
    let roll: Vec3 = [1, 0, 0];
    if (l.drive === 'xdrive') roll = [Math.SQRT1_2, -Math.sign(c[0] * c[1]) * Math.SQRT1_2, 0];
    else if (l.drive === 'omni' && s[0] < s[1]) roll = [0, 1, 0]; // a sideways wheel of an H-drive
    const k = w.motor.reversed ? -1 : 1;
    let steering: { jointId: string; actuatorId: string } | undefined;
    if (l.drive === 'swerve') {
      const jointId = `steer${i + 1}`;
      steering = { jointId, actuatorId: addDrive(w.steer!.servo) };
      const origin: Vec3 = [round(c[0]), round(c[1]), 0];
      joints.push({
        id: jointId,
        kind: 'revolute',
        parent: 'chassis',
        child: jointId,
        origin,
        axis: [0, 0, 1],
        limits: est([-3.1416, 3.1416], 'half a turn each way'),
        source: 'manual',
      });
      nodes.push({ name: `joint:${jointId}`, origin, parts: w.steer!.parts });
    }
    nodes.push({
      name: `wheel:${id}`,
      parent: steering && `joint:${steering.jointId}`,
      origin: c,
      parts: w.parts,
    });
    return {
      id,
      partIds: [],
      position: [round(c[0]), round(c[1]), 0],
      forward: roll.map((v) => round(v * k, 6)),
      radius: { value: round(w.diameter / 2), origin: 'edited' },
      // front left and back right push along one diagonal, the other two along the other
      rollerAngle: l.drive === 'mecanum' ? (c[0] * c[1] > 0 ? -1 : 1) * (Math.PI / 4) : 0,
      actuatorId,
      transmissionId,
      steering,
    };
  });

  const jointName = (on: string) => (l.moving.some((m) => m.id === on) ? on : undefined);
  for (const m of l.moving) {
    const origin = toBody(frame, m.kind === 'turn' ? m.axle : centre(boxOf(m.parts.map((p) => parts[p]!))!));
    joints.push({
      id: m.id,
      kind: m.kind === 'turn' ? 'revolute' : 'prismatic',
      parent: jointName(m.on) ?? 'chassis',
      child: m.id,
      origin: origin.map((v) => round(v)),
      axis: directionOf(m.direction),
      limits: { value: limitsOf(m), origin: 'edited' },
      source: 'manual',
      drive: {
        actuatorId: addDrive(m.motor),
        // positive power after setDirection moves it the way its direction points
        perRad: perRad(m) * (m.motor.reversed ? -1 : 1),
        carries: { mass: m.mass / m.motors, com: centre(box(m.parts)).map((v) => round(v)) },
      },
    });
    nodes.push({ name: `joint:${m.id}`, parent: jointName(m.on) && `joint:${m.on}`, origin, parts: m.parts });
  }

  const rollers = l.rollers.map((r) => {
    const b = box(r.parts);
    const s = size(b);
    const c = centre(b);
    const axis = directionOf(r.direction);
    // along the axle its box is as long as the roller; across it, twice the radius
    const k = r.direction.along === 'front' ? 0 : r.direction.along === 'left' ? 1 : 2;
    const across = [0, 1, 2].filter((i) => i !== k).map((i) => s[i]!);
    const radius = round(Math.max(...across) / 2);
    const sign = (r.flip ? -1 : 1) * (r.motor?.reversed ? -1 : 1);
    nodes.push({
      name: `roller:${r.id}`,
      parent: jointName(r.on) && `joint:${r.on}`,
      origin: c,
      parts: r.parts,
    });
    const spec = ROLLER[r.use];
    return {
      id: r.id,
      name: r.name,
      actuatorId: r.motor && addDrive(r.motor),
      jointId: jointName(r.on),
      center: c.map((v) => round(v)),
      axis: axis.map((v) => v * sign + 0),
      radius: cad(radius),
      halfLength: cad(round(s[k]! / 2)),
      ratio: { value: r.motor ? 1 / r.motor.ratio : 1, origin: 'edited' },
      inertia: est(r.motor ? 1.2e-4 : 1e-5, 'guessed, like the Starter Bot’s'),
      stiffness: est(spec.stiffness, 'as on the Starter Bot'),
      friction: est(spec.friction, 'as on the Starter Bot'),
      grip: spec.grip,
    };
  });

  const taken = new Set(nodes.flatMap((n) => n.parts));
  const chassis = parts.flatMap((_, i) => (taken.has(i) ? [] : [i]));
  nodes.unshift({ name: 'body', origin: [0, 0, 0], parts: chassis });
  const still = box([...chassis, ...l.wheels.flatMap((w) => [...w.parts, ...(w.steer?.parts ?? [])])]);
  const half = size(still).map((v) => round(v / 2)) as Vec3;
  const mid = centre(still).map((v) => round(v)) as Vec3;
  const third = l.mass / 3;
  const robot = migrateRobot({
    schemaVersion: 1,
    id: l.id,
    name: l.name.trim(),
    notes: l.notes.trim(),
    source: { kind: 'step', ref: l.name.trim(), importedAt: today },
    parts: [
      {
        id: 'robot',
        name: 'Whole robot',
        cadName: l.name.trim(),
        mass: { value: l.mass, origin: 'edited' },
        com: est(mid, 'centre of the bounding box'),
        inertia: est(
          [
            third * (half[1] ** 2 + half[2] ** 2),
            third * (half[0] ** 2 + half[2] ** 2),
            third * (half[0] ** 2 + half[1] ** 2),
            0,
            0,
            0,
          ],
          'solid box the size of the robot',
        ),
        material: 'aluminium',
        groupId: 'chassis',
        pose: { p: [0, 0, 0], q: [0, 0, 0, 1] },
      },
    ],
    groups: [{ id: 'chassis', name: 'Chassis', partIds: ['robot'] }],
    joints,
    actuators: [...actuators.values()],
    transmissions,
    mechanisms: [
      {
        id: 'drive',
        name: 'Drivetrain',
        partIds: [],
        source: 'manual',
        type: 'drivetrain',
        kind: l.drive,
        wheels,
        friction: est(0.9, 'as on the Starter Bot'),
        rollerFriction: est(0.02, 'as on the Starter Bot'),
      },
    ],
    rollers,
    controls: l.controls,
    grabs: l.grabs.map((g) => ({
      id: g.id,
      name: g.name,
      center: toBody(frame, g.center).map((v) => round(v)),
      radius: g.radius,
      jointId: jointName(g.on),
      takes: g.takes,
    })),
    preload: l.preload.map((p) => toBody(frame, p).map((v) => round(v))),
    sensors: [],
    collider: { halfExtents: half, center: mid },
  });
  return { robot, frame, nodes };
}

/** Sensible first controls for whatever has been marked: the ones the built-in robots use, then the D-pad. */
export function suggestControls(l: Labels): Control[] {
  const out: Control[] = [];
  const spare: Control['button'][] = [
    'y',
    'b',
    'x',
    'a',
    'left_bumper',
    'left_stick_button',
    'right_stick_button',
  ];
  const pairs: [Control['button'], Control['button']][] = [
    ['dpad_up', 'dpad_down'],
    ['dpad_right', 'dpad_left'],
  ];
  const next = () => spare.shift() ?? 'a';
  const add = (id: string, name: string, button: Control['button'], action: unknown) =>
    void out.push(Control.parse({ id, name, button, action }));
  const powers = (rs: RollerLabel[], p: number) =>
    Object.fromEntries(rs.flatMap((r) => (r.motor ? [[r.motor.hwName, p]] : [])));
  const intakes = l.rollers.filter((r) => r.use !== 'launcher' && r.motor);
  const launchers = l.rollers.filter((r) => r.use === 'launcher' && r.motor);
  if (intakes.length) {
    add('intakeIn', 'Intake', 'right_trigger', { type: 'power', powers: powers(intakes, 1) });
    add('intakeOut', 'Outtake', 'left_trigger', { type: 'power', powers: powers(intakes, -1) });
  }
  if (launchers.length)
    add('launch', 'Launcher on or off', 'right_bumper', {
      type: 'power',
      powers: powers(launchers, 1),
      toggle: true,
    });
  const fingers = l.moving.filter(
    (m) => l.grabs.some((g) => g.on === m.on) && m.kind === 'turn' && m.on !== 'chassis',
  );
  for (const g of l.grabs)
    add(`${g.id}Grab`, `${g.name}: grab or drop`, next(), {
      type: 'grab',
      grabId: g.id,
      fingers: Object.fromEntries(
        fingers
          .filter((m) => m.on === g.on)
          .map((m) => {
            const [lo, hi] = limitsOf(m);
            return [m.id, [0, Math.abs(hi) > Math.abs(lo) ? hi : lo]];
          }),
      ),
    });
  for (const m of l.moving) {
    if (fingers.includes(m)) continue;
    const [plus, minus] = pairs.shift() ?? [next(), next()];
    const [a, b] = m.kind === 'slide' ? ['up', 'down'] : ['one way', 'back'];
    add(`${m.id}Plus`, `${m.name} ${a}`, plus, { type: 'power', powers: { [m.motor.hwName]: 1 } });
    add(`${m.id}Minus`, `${m.name} ${b}`, minus, { type: 'power', powers: { [m.motor.hwName]: -1 } });
  }
  return out;
}

const WHEEL_NAME = /mecanum|omni.?wheel|traction.?wheel|wheel.*\b(96|104|86|75|90|72) ?mm|SR-DRIVE/i;
/** goBILDA's soft wheels are for intakes and launchers. */
const SOFT_WHEEL = /\b36(13|18|26)-\d{4}-\d{4}/;

/** Wheels the tool recognises by part name: parts of one wheel lie close together. Only a suggestion. */
export function suggestWheels(parts: PartBox[]): number[][] {
  const near = (a: number, b: number) => {
    const [p, q] = [centre(parts[a]!), centre(parts[b]!)];
    return Math.hypot(...p.map((v, k) => v - q[k]!)) < 0.06;
  };
  let groups: number[][] = [];
  parts.forEach((p, i) => {
    if (SOFT_WHEEL.test(p.name)) return;
    if (!wheelParts.some((w) => w.match.test(p.name)) && !WHEEL_NAME.test(p.name)) return;
    const mine = groups.filter((g) => g.some((j) => near(i, j)));
    groups = [...groups.filter((g) => !mine.includes(g)), [...mine.flat(), i]];
  });
  // tyres and rollers often have a name of their own, so take everything inside
  return groups
    .filter((g) => Math.max(...size(boxOf(g.map((i) => parts[i]!))!)) > 0.06)
    .map((g) => partsInside(parts, g));
}

/** These parts, and every part whose middle is in the box around them. */
export function partsInside(parts: PartBox[], ids: number[]): number[] {
  const b = boxOf(ids.map((i) => parts[i]!));
  if (!b) return [];
  return parts.flatMap((p, i) =>
    ids.includes(i) || centre(p).every((v, k) => v >= b.min[k]! && v <= b.max[k]!) ? [i] : [],
  );
}

/** The motor or servo model nearest to some parts, going by part numbers. */
export function nearestModel(parts: PartBox[], ids: number[], kind: 'motor' | 'servo'): string | undefined {
  const b = boxOf(ids.map((i) => parts[i]!));
  if (!b) return undefined;
  const c = centre(b);
  const models = kind === 'motor' ? motors : servos;
  let best: { far: number; id: string } | undefined;
  for (const p of parts) {
    const m = models.find((x) => x.match.test(p.name));
    if (!m) continue;
    const far = Math.hypot(...centre(p).map((v, i) => v - c[i]!));
    if (far < (best?.far ?? 0.3)) best = { far, id: m.id };
  }
  return best?.id;
}

/** A wheel's catalogue diameter, or the height of its box (m). */
export function wheelDiameter(parts: PartBox[], ids: number[]): number {
  const known = wheelParts.find((w) => ids.some((i) => w.match.test(parts[i]!.name)));
  const b = boxOf(ids.map((i) => parts[i]!));
  return known?.diameter.value ?? (b ? round(Math.max(...size(b)), 3) : 0);
}

/** Top speed of the drivetrain on paper, m/s: something to check with the team. */
export function topSpeed(l: Labels): number | undefined {
  const w = l.wheels[0];
  if (!w || !motors.some((m) => m.id === w.motor.model)) return undefined;
  return (findMotor(w.motor.model).freeSpeed.value / w.motor.ratio) * (w.diameter / 2);
}
