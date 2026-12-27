// Concept Bot 3 as shipped: it starts legally, drives on its swerve modules, takes balls in at both ends, shoots them
// standing and driving, and places in FLOWERs.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { migrateRobot, type Drivetrain } from '@bossingyourbot/protocol';
import type { CarouselCommand } from './ballPath.js';
import { drivePowers } from './drive.js';
import { snapToWall, startProblems } from './match.js';
import { robotMass } from './robotMass.js';
import {
  DriveSim,
  FLOWERS,
  initPhysics,
  WALL_INNER,
  type PieceDef,
  type Pose,
  type StaticMesh,
} from './sim.js';

const read = (f: string) =>
  JSON.parse(readFileSync(new URL(`../../../apps/web/public/${f}`, import.meta.url), 'utf8'));
const robot = migrateRobot(read('samples/concept-bot-3/robot.json'));
const field = read('fields/biobuzz/collision.json').meshes as StaticMesh[];
const drive = robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;

const REST: CarouselCommand = { intake: 0, shoot: false, place: false };
const still = { forward: 0, left: 0, turn: 0 };
const ball = (color: PieceDef['color'], p: PieceDef['p'], onRobot = false): PieceDef => ({
  kind: color === 'yellow' ? 'pollen' : 'nectar',
  color,
  p,
  r: color === 'yellow' ? 0.0355 : 0.0458,
  onRobot,
});
const loaded = (...colors: PieceDef['color'][]) => colors.map((c) => ball(c, [0, 0, 0.1], true));
const make = (start: Pose, pieces: PieceDef[]) => new DriveSim(robot, robotMass(robot), start, field, pieces);
/** Runs until `done` or for `seconds`, as the app does: the robot steers itself when it asks to. */
const run = (
  sim: DriveSim,
  cmd: CarouselCommand | undefined,
  seconds: number,
  done = () => false,
  go = still,
) => {
  sim.setCarousel(cmd);
  for (let i = 0; i < seconds * 240 && !done(); i++) {
    const c = sim.carousel!.drive ?? go;
    sim.setPowers(drivePowers(drive, robot.actuators, { ...c, turn: sim.carousel!.turn ?? c.turn }));
    sim.step();
  }
};
const held = (sim: DriveSim) => sim.state().carousel!.held;
const inCell = (sim: DriveSim, side = -1) =>
  sim.pieces.filter((_, i) => {
    const [x, y, z] = sim.piecePosition(i);
    return z > 1.1 && y * side > 0.1 && x > -0.6 && x < -0.05;
  }).length;

beforeAll(() => initPhysics());

it('fits the 18 in starting cube (R102), has 8 motors at most (R503) and starts legally', () => {
  expect(Math.max(...robot.collider.halfExtents) * 2).toBeLessThan(0.457);
  expect(robot.actuators.filter((a) => a.kind === 'motor').length).toBe(8);
  expect(
    startProblems(robot.collider, snapToWall(robot.collider, { x: -1.586, y: 0, heading: 0 }), 'red'),
  ).toEqual([]);
});

it('drives as fast sideways as ahead, near the 2.6 m/s it is geared for, and turns', () => {
  const go = (cmd: typeof still, x = 0, y = 0) => {
    const sim = new DriveSim(robot, robotMass(robot), { x, y, heading: 0 });
    sim.setPowers(drivePowers(drive, robot.actuators, cmd));
    for (let i = 0; i < 276; i++) sim.step(); // stops short of the wall
    const s = sim.state();
    sim.free();
    return s;
  };
  const ahead = go({ ...still, forward: 1 }, -1.4);
  expect(ahead.v[0]).toBeGreaterThan(2.45);
  expect(ahead.v[0]).toBeLessThan(2.65);
  expect(Math.abs(ahead.p[1])).toBeLessThan(0.02);
  const left = go({ ...still, left: 1 }, 0, -1.4);
  expect(left.v[1]).toBeGreaterThan(2.4);
  expect(Math.abs(left.p[0])).toBeLessThan(0.05);
  expect(Math.abs(left.joints.steerFrontLeft!)).toBeCloseTo(Math.PI / 2, 2);
  expect(go({ ...still, turn: 0.3 }).heading).toBeGreaterThan(0.2);
});

it('reverses a wheel instead of turning it right round, and never past its servo’s range', () => {
  const sim = new DriveSim(robot, robotMass(robot), { x: 0, y: 0, heading: 0 });
  const angle = () => sim.state().joints.steerBackLeft!;
  const go = (forward: number, left: number) => {
    sim.setPowers(drivePowers(drive, robot.actuators, { forward, left, turn: 0 }));
    for (let i = 0; i < 120; i++) sim.step();
  };
  go(0.2, 0);
  go(-0.2, 0);
  expect(angle()).toBeCloseTo(0, 5);
  expect(sim.state().v[0]).toBeLessThan(0);
  for (let a = 0; a < 14; a += 0.7) {
    go(0.2 * Math.cos(a), 0.2 * Math.sin(a));
    expect(Math.abs(angle())).toBeLessThanOrEqual(Math.PI + 1e-6);
  }
  sim.free();
});

it('takes balls in at both ends, stops at 4 (G407) and leaves blue NECTAR alone (G408)', () => {
  const rows = [0.5, 0.75, 1].flatMap((d) => [
    ball('yellow', [d, -1.2, 0.05]),
    ball('red', [-d, -1.2, 0.05]),
  ]);
  const sim = make({ x: 0, y: -1.2, heading: 0 }, rows);
  run(sim, { ...REST, intake: 1 }, 4, undefined, { ...still, forward: 0.3 });
  expect(sim.state().carousel).toMatchObject({ held: 2, nectar: 0 });
  run(sim, { ...REST, intake: 1 }, 6, undefined, { ...still, forward: -0.3 });
  expect(sim.state().carousel).toMatchObject({ held: 4, nectar: 2 });
  sim.free();

  const blue = make({ x: -0.6, y: -1.2, heading: 0 }, [ball('blue', [-0.2, -1.2, 0.05])]);
  run(blue, { ...REST, intake: 1 }, 2, undefined, { ...still, forward: 0.2 });
  expect(held(blue)).toBe(0);
  blue.free();
});

it('holds four NECTAR inside itself, none in another', () => {
  const sim = make({ x: 0, y: -1.2, heading: 0 }, loaded('red', 'red', 'red', 'red'));
  run(sim, REST, 0.5);
  const at = [0, 1, 2, 3].map((i) => sim.toBody(sim.piecePosition(i)));
  for (const [i, p] of at.entries()) {
    expect(Math.abs(p[0]) + 0.0458).toBeLessThan(robot.collider.halfExtents[0]);
    for (const q of at.slice(i + 1))
      expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).toBeGreaterThan(0.0915);
  }
  // the belt arms give way for them, within their travel
  expect(sim.state().joints.armFront).toBeGreaterThan(0.03);
  expect(sim.state().joints.armFront).toBeLessThan(0.032);
  sim.free();
});

it('puts balls out at both ends, but not into a wall', () => {
  const sim = make({ x: 0, y: -1.2, heading: 0 }, loaded('yellow', 'red'));
  run(sim, { ...REST, intake: -1 }, 5, () => held(sim) === 0);
  run(sim, REST, 0.5);
  const [front, back] = [sim.piecePosition(0), sim.piecePosition(1)];
  expect(front[0]).toBeGreaterThan(robot.collider.halfExtents[0]);
  expect(back[0]).toBeLessThan(-robot.collider.halfExtents[0]);
  sim.free();

  const wall = make({ x: WALL_INNER - 0.225, y: 0, heading: 0 }, loaded('yellow'));
  run(wall, { ...REST, intake: -1 }, 2);
  expect(held(wall)).toBe(1);
  expect(wall.state().carousel!.status).toBe('No room to let a ball out');
  wall.free();
});

it.each([
  ['before a TIP', -1, 1.2],
  ['from the other side after one, with its front the wrong way', 1, 1.4],
])(
  'shoots POLLEN and NECTAR into the up CELL %s',
  (_, side, heading) => {
    const sim = make({ x: 0.2, y: 1.45 * side, heading }, loaded('yellow', 'red', 'yellow', 'red'));
    if (side > 0) sim.tipHive(sim.hiveMeshes.findIndex((m) => /Red/.test(m.name)));
    run(sim, { ...REST, shoot: true }, 10, () => held(sim) === 0);
    run(sim, REST, 2);
    expect(inCell(sim, side)).toBe(4);
    sim.free();
  },
  30_000,
);

it('shoots while it drives past the HIVE at 1 m/s', () => {
  const sim = make({ x: -1.4, y: -1.45, heading: 0 }, loaded('yellow', 'yellow', 'yellow', 'yellow'));
  run(sim, REST, 2.5);
  let slowest = Infinity;
  let last = 4;
  run(
    sim,
    { ...REST, shoot: true },
    3,
    () => {
      // the first ball leaves while it is still speeding up
      if (held(sim) < last && last < 4) slowest = Math.min(slowest, sim.state().v[0]);
      last = held(sim);
      return sim.pose().x > 0.1;
    },
    { ...still, forward: 0.4 },
  );
  expect(last).toBeLessThanOrEqual(1);
  expect(slowest).toBeGreaterThan(0.9);
  run(sim, REST, 2);
  expect(inCell(sim)).toBe(4 - last);
  sim.free();
}, 30_000);

it.each([0, 1, 2, 3])(
  'lines itself up with FLOWER %i and drops NECTAR in first',
  (f) => {
    const [fx, fy] = FLOWERS[f]!;
    const [nx, ny] = Math.abs(fx) > Math.abs(fy) ? [-Math.sign(fx), 0] : [0, -Math.sign(fy)];
    const start = { x: fx + 0.65 * nx - 0.2 * ny, y: fy + 0.65 * ny + 0.2 * nx, heading: 2 };
    const sim = make(start, loaded('yellow', 'red'));
    run(sim, { ...REST, place: true }, 12, () => held(sim) === 1);
    expect(sim.state().carousel!.nectar).toBe(0);
    run(sim, REST, 2.5);
    const [x, y, z] = sim.piecePosition(1);
    expect(Math.hypot(x - fx, y - fy)).toBeLessThan(0.02);
    expect(z).toBeLessThan(0.51);
    expect(sim.state().joints).toMatchObject({ lift: 0, tray: 0 });
    sim.free();
  },
  30_000,
);

it('finishes a ball that is on its way when the driver changes their mind', () => {
  const [fx, fy] = FLOWERS[3];
  const sim = make({ x: fx - 0.6, y: fy + 0.4, heading: 0 }, loaded('yellow', 'yellow', 'yellow', 'yellow'));
  for (let i = 0; i < 40; i++) run(sim, { ...REST, shoot: i % 2 === 0, place: i % 2 === 1 }, 0.15);
  run(sim, REST, 3);
  // none is lost or counted twice: each is on the robot, in the CELL, in the FLOWER or on the floor
  const free = [0, 1, 2, 3].filter((i) => sim.isLoose(i)).length;
  expect(free + held(sim)).toBe(4);
  sim.free();
}, 30_000);

it('says why it does not shoot or place', () => {
  const says = (start: Pose, pieces: PieceDef[], cmd: Partial<CarouselCommand>) => {
    const sim = make(start, pieces);
    run(sim, { ...REST, ...cmd }, 1);
    const { status } = sim.state().carousel!;
    sim.free();
    return status;
  };
  const near = { x: -0.32, y: -1, heading: 0 };
  expect(says(near, loaded('yellow'), { shoot: true })).toBe('Back away from your HIVE');
  expect(says({ ...near, y: 1.45 }, loaded('red'), { shoot: true })).toBe(
    'Drive round to the open side of your HIVE',
  );
  expect(says(near, [], { shoot: true })).toBe('Nothing to shoot');
  expect(says(near, loaded('red'), { place: true })).toBe('Drive up to a FLOWER first');
  expect(says(near, loaded('red', 'red', 'red', 'red'), { intake: 1 })).toBe('Full: 4 balls is the limit');
});

it('keeps still while the robot is disabled, and gets its pre-loads back on a reset', () => {
  const sim = make({ x: 0.2, y: -1.45, heading: 0 }, loaded('yellow', 'yellow', 'yellow', 'yellow'));
  run(sim, undefined, 1);
  expect(sim.state().joints.gateFront).toBe(0);
  expect(sim.state().motorVelocity.launcher).toBeCloseTo(0);
  run(sim, { ...REST, shoot: true }, 8, () => held(sim) < 3);
  expect(held(sim)).toBeLessThan(3);
  sim.resetPieces();
  expect(held(sim)).toBe(4);
  sim.free();
});
