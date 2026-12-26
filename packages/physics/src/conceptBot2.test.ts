// Concept Bot 2 as shipped: it starts legally, drives, takes both kinds of ball in, puts them out, and shoots them.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { migrateRobot, type Drivetrain } from '@bossingyourbot/protocol';
import type { CarouselCommand } from './ballPath.js';
import { drivePowers } from './drive.js';
import { snapToWall, startProblems } from './match.js';
import { robotMass } from './robotMass.js';
import { DriveSim, initPhysics, WALL_INNER, type PieceDef, type Pose, type StaticMesh } from './sim.js';

const read = (f: string) =>
  JSON.parse(readFileSync(new URL(`../../../apps/web/public/${f}`, import.meta.url), 'utf8'));
const robot = migrateRobot(read('samples/concept-bot-2/robot.json'));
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
    sim.setPowers(drivePowers(drive, robot.actuators, sim.carousel!.drive ?? go));
    sim.step();
  }
};
const held = (sim: DriveSim) => sim.state().carousel!.held;

beforeAll(() => initPhysics());

it('fits the 18 in starting cube (R102), has 8 motors at most (R503) and starts legally', () => {
  expect(Math.max(...robot.collider.halfExtents) * 2).toBeLessThan(0.457);
  expect(robot.actuators.filter((a) => a.kind === 'motor').length).toBe(8);
  expect(
    startProblems(robot.collider, snapToWall(robot.collider, { x: -1.586, y: 0, heading: 0 }), 'red'),
  ).toEqual([]);
});

it('drives, strafes and turns the way the driver asks, near the speed SWYFT lists (6.4 ft/s)', () => {
  const go = (cmd: typeof still) => {
    const sim = new DriveSim(robot, robotMass(robot));
    sim.setPowers(drivePowers(drive, robot.actuators, cmd));
    for (let i = 0; i < 180; i++) sim.step(); // stops short of the wall
    const s = sim.state();
    sim.free();
    return s;
  };
  const ahead = go({ ...still, forward: 1 });
  expect(ahead.v[0]).toBeGreaterThan(1.8);
  expect(ahead.v[0]).toBeLessThan(2.15);
  expect(Math.abs(ahead.p[1])).toBeLessThan(0.02);
  expect(go({ ...still, left: 1 }).p[1]).toBeGreaterThan(0.2);
  expect(go({ ...still, turn: 0.3 }).heading).toBeGreaterThan(0.2);
});

it('takes in POLLEN and its own NECTAR, stops at 4 (G407) and leaves blue NECTAR alone (G408)', () => {
  const row = (['yellow', 'red', 'yellow', 'red', 'yellow'] as const).map((c, i) =>
    ball(c, [-0.8 + 0.25 * i, -1.2 + 0.03 * i, 0.05]),
  );
  const sim = make({ x: -1.3, y: -1.2, heading: 0 }, row);
  run(sim, { ...REST, intake: 1 }, 6, undefined, { ...still, forward: 0.2 });
  expect(sim.state().carousel).toMatchObject({ held: 4, nectar: 2 });
  sim.free();

  const blue = make({ x: -1.3, y: -1.2, heading: 0 }, [ball('blue', [-0.9, -1.2, 0.05])]);
  run(blue, { ...REST, intake: 1 }, 2, undefined, { ...still, forward: 0.2 });
  expect(held(blue)).toBe(0);
  blue.free();
});

it('holds four NECTAR inside itself, none in another', () => {
  const sim = make({ x: 0, y: -1.2, heading: 0 }, loaded('red', 'red', 'red', 'red'));
  run(sim, REST, 0.5);
  const at = [0, 1, 2, 3].map((i) => sim.toBody(sim.piecePosition(i)));
  for (const [i, p] of at.entries()) {
    expect(p[0] + 0.0458).toBeLessThan(robot.collider.halfExtents[0] + 0.035);
    for (const q of at.slice(i + 1))
      expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).toBeGreaterThan(0.0915);
  }
  // the floor and the intake give way for them
  expect(sim.state().joints.pad5).toBeCloseTo(0.0206, 3);
  expect(sim.state().joints.intakeFloat).toBeLessThan(0.028);
  sim.free();
});

it('puts balls back out of the front, but not into a wall, and can take them in again', () => {
  const sim = make({ x: 0, y: -1.2, heading: 0 }, loaded('yellow', 'red'));
  run(sim, { ...REST, intake: -1 }, 5, () => held(sim) === 0);
  run(sim, REST, 0.5);
  expect(held(sim)).toBe(0);
  for (const i of [0, 1]) expect(sim.piecePosition(i)[0]).toBeGreaterThan(robot.collider.halfExtents[0]);
  run(sim, { ...REST, intake: 1 }, 5, () => held(sim) === 2, { ...still, forward: 0.3 });
  expect(held(sim)).toBe(2);
  sim.free();

  const wall = make({ x: WALL_INNER - 0.225, y: 0, heading: 0 }, loaded('yellow'));
  run(wall, { ...REST, intake: -1 }, 2);
  expect(held(wall)).toBe(1);
  expect(wall.state().carousel!.status).toBe('No room in front to let a ball out');
  wall.free();
});

it.each([
  ['before a TIP', -1, 0.3],
  ['from the other side after one', 1, -2.8],
])(
  'turns itself round and shoots POLLEN and NECTAR into the up CELL %s',
  (_, side, heading) => {
    const sim = make({ x: 0.3, y: 1.45 * side, heading }, loaded('yellow', 'red', 'yellow', 'red'));
    if (side > 0) sim.tipHive(sim.hiveMeshes.findIndex((m) => /Red/.test(m.name)));
    run(sim, { ...REST, shoot: true }, 10, () => held(sim) === 0);
    expect(sim.state().carousel!.backwards).toBe(true);
    run(sim, REST, 2);
    expect(sim.state().carousel!.backwards).toBe(false);
    const inCell = [0, 1, 2, 3].filter((i) => {
      const [x, y, z] = sim.piecePosition(i);
      return z > 1.1 && y * side > 0.1 && x > -0.6 && x < -0.05;
    });
    // one in a while bounces off the CELL's back wall and rolls out again
    expect(inCell.length).toBeGreaterThanOrEqual(3);
    sim.free();
  },
  30_000,
);

it('says why it does not shoot or place', () => {
  const says = (start: Pose, pieces: PieceDef[], cmd: Partial<CarouselCommand>) => {
    const sim = make(start, pieces);
    run(sim, { ...REST, ...cmd }, 1);
    const { status } = sim.state().carousel!;
    sim.free();
    return status;
  };
  const near = { x: -0.32, y: -1.1, heading: 0 };
  expect(says(near, loaded('yellow'), { shoot: true })).toBe('Back away from your HIVE');
  expect(says({ ...near, y: 1.45 }, loaded('red'), { shoot: true })).toBe(
    'Drive round to the open side of your HIVE',
  );
  expect(says(near, [], { shoot: true })).toBe('Nothing to shoot');
  expect(says(near, loaded('red'), { place: true })).toBe('This robot cannot place in FLOWERs');
});

it('keeps still while the robot is disabled, and gets its pre-loads back on a reset', () => {
  const sim = make({ x: 0.3, y: -1.45, heading: 0 }, loaded('yellow', 'yellow', 'yellow', 'yellow'));
  run(sim, undefined, 1);
  expect(sim.state().joints.gate).toBe(0);
  expect(sim.state().motorVelocity.launcher).toBeCloseTo(0);
  run(sim, { ...REST, shoot: true }, 8, () => held(sim) < 3);
  expect(held(sim)).toBeLessThan(3);
  sim.resetPieces();
  expect(held(sim)).toBe(4);
  sim.free();
});
