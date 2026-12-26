// Concept Bot 1 as shipped: it starts legally, drives, takes balls in, puts them out, shoots and places in a FLOWER.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { migrateRobot, type Drivetrain, type Vec3 } from '@bossingyourbot/protocol';
import type { CarouselCommand } from './carousel.js';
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

const file = new URL('../../../apps/web/public/samples/concept-bot-1/robot.json', import.meta.url);
const robot = migrateRobot(JSON.parse(readFileSync(file, 'utf8')));
const drive = robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;

beforeAll(() => initPhysics());

it('fits the 18 in starting cube (R102) and starts legally against the wall', () => {
  expect(Math.max(...robot.collider.halfExtents) * 2).toBeLessThan(0.457);
  expect(
    startProblems(robot.collider, snapToWall(robot.collider, { x: -1.586, y: 0, heading: 0 }), 'red'),
  ).toEqual([]);
});

it('drives forward, strafes and turns the way the driver asks, pushing a ball ahead of it', () => {
  const go = (cmd: { forward: number; left: number; turn: number }) => {
    const ball = { kind: 'pollen', color: 'yellow', p: [0.4, 0, 0.0355], r: 0.0355 } as const;
    const sim = new DriveSim(
      robot,
      robotMass(robot),
      { x: 0, y: 0, heading: 0 },
      [],
      [{ ...ball, p: [...ball.p] }],
    );
    sim.setPowers(drivePowers(drive, robot.actuators, cmd));
    for (let i = 0; i < 120; i++) sim.step();
    const s = sim.state();
    sim.free();
    return s;
  };
  const ahead = go({ forward: 1, left: 0, turn: 0 });
  expect(ahead.p[0]).toBeGreaterThan(0.3);
  expect(Math.abs(ahead.p[1])).toBeLessThan(0.02);
  expect(ahead.pieces[0]!).toBeGreaterThan(ahead.p[0] + robot.collider.halfExtents[0]);
  expect(go({ forward: 0, left: 1, turn: 0 }).p[1]).toBeGreaterThan(0.2);
  expect(go({ forward: 0, left: 0, turn: 1 }).heading).toBeGreaterThan(0.5);
});

// ---- ball handling (carousel.ts), in the real field

const read = (f: string) =>
  JSON.parse(readFileSync(new URL(`../../../apps/web/public/${f}`, import.meta.url), 'utf8'));
const field = read('fields/biobuzz/collision.json').meshes as StaticMesh[];
const ball = (color: PieceDef['color'], p: Vec3, onRobot = false): PieceDef => ({
  kind: color === 'yellow' ? 'pollen' : 'nectar',
  color,
  p,
  r: color === 'yellow' ? 0.0355 : 0.0458,
  onRobot,
});
const loaded = (...colors: PieceDef['color'][]) => colors.map((c) => ball(c, [0, 0, 0.1], true));
const REST: CarouselCommand = { intake: 0, shoot: false, place: false };
const still = { forward: 0, left: 0, turn: 0 };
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

it('starts with its pre-loads in the carousel and gets them back on a reset', () => {
  const sim = make({ x: 0, y: -1.4, heading: 0 }, loaded('yellow', 'yellow', 'yellow', 'yellow'));
  expect(held(sim)).toBe(4);
  run(sim, { ...REST, shoot: true }, 8, () => held(sim) < 3);
  expect(held(sim)).toBeLessThan(3);
  sim.resetPieces();
  expect(held(sim)).toBe(4);
  sim.free();
});

it('takes in POLLEN and its own NECTAR, stops at 4 (G407) and leaves blue NECTAR alone (G408)', () => {
  const row = (['yellow', 'red', 'yellow', 'yellow', 'yellow'] as const).map((c, i) =>
    ball(c, [-0.8 + 0.25 * i, -1.2, 0.05]),
  );
  const sim = make({ x: -1.3, y: -1.2, heading: 0 }, row);
  run(sim, { ...REST, intake: 1 }, 6, undefined, { ...still, forward: 0.2 });
  expect(sim.state().carousel).toMatchObject({ held: 4, nectar: 1 });
  sim.free();

  const blue = make({ x: -1.3, y: -1.2, heading: 0 }, [ball('blue', [-0.9, -1.2, 0.05])]);
  run(blue, { ...REST, intake: 1 }, 2, undefined, { ...still, forward: 0.2 });
  expect(held(blue)).toBe(0);
  blue.free();
});

it('puts balls back out of the front, but not into a wall', () => {
  const sim = make({ x: 0, y: -1.2, heading: 0 }, loaded('yellow', 'red'));
  run(sim, { ...REST, intake: -1 }, 5, () => held(sim) === 0);
  run(sim, REST, 0.5);
  expect(held(sim)).toBe(0);
  for (const i of [0, 1]) expect(sim.piecePosition(i)[0]).toBeGreaterThan(robot.collider.halfExtents[0]);
  sim.free();

  const wall = make({ x: WALL_INNER - 0.225, y: 0, heading: 0 }, loaded('yellow'));
  run(wall, { ...REST, intake: -1 }, 2);
  expect(held(wall)).toBe(1);
  wall.free();
});

it.each([
  ['before a TIP', -1, 0.3],
  ['from the other side after one', 1, -2.8],
])(
  'shoots its POLLEN into the up CELL %s',
  (_, side, heading) => {
    const sim = make({ x: -0.32, y: 1.45 * side, heading }, loaded('yellow', 'yellow', 'yellow', 'yellow'));
    if (side > 0) {
      const i = sim.hiveMeshes.findIndex((m) => /Red/.test(m.name));
      // what a TIP leaves behind: the HIVE on its other damper
      sim.tipHive(i);
    }
    run(sim, { ...REST, shoot: true }, 10, () => held(sim) === 0);
    run(sim, REST, 2);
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

it('never shoots NECTAR, nor from where the CELL cannot be hit', () => {
  const nectar = make({ x: -0.32, y: -1.45, heading: 0 }, loaded('red'));
  run(nectar, { ...REST, shoot: true }, 3);
  expect(held(nectar)).toBe(1);
  nectar.free();
  const behind = make({ x: -0.32, y: 1.45, heading: 0 }, loaded('yellow'));
  run(behind, { ...REST, shoot: true }, 3);
  expect(behind.state().carousel).toMatchObject({
    held: 1,
    status: 'Drive round to the open side of your HIVE',
  });
  behind.free();
});

it.each(FLOWERS.map(([x, y], i) => [i, x, y] as const))(
  'lines itself up with FLOWER %i and drops NECTAR on top of its POLLEN, inside 29 in (R105)',
  (_, fx, fy) => {
    const staged = (read('fields/biobuzz/pieces.json').pieces as PieceDef[]).filter(
      (p) => Math.hypot(p.p[0] - fx, p.p[1] - fy) < 0.1,
    );
    const [nx, ny] = Math.abs(fx) > Math.abs(fy) ? [-Math.sign(fx), 0] : [0, -Math.sign(fy)];
    const start = {
      x: fx + 0.6 * nx - 0.2 * ny,
      y: fy + 0.6 * ny + 0.2 * nx,
      heading: Math.atan2(ny, nx) + 1.5,
    };
    const sim = make(start, [...loaded('yellow', 'red'), ...staged]);
    let top = 0;
    run(sim, { ...REST, place: true }, 12, () => {
      top = Math.max(top, 4 * sim.state().joints.lift1!);
      return sim.state().carousel!.nectar === 0;
    });
    run(sim, REST, 1.5);
    // the tipped cradle's highest corner in the CAD is 163 mm above the lift's own travel
    expect(top + 0.1631).toBeLessThan(0.7365);
    expect(held(sim)).toBe(1); // NECTAR went first
    const [x, y, z] = sim.piecePosition(1);
    expect(Math.hypot(x - fx, y - fy)).toBeLessThan(0.06);
    expect(z).toBeGreaterThan(0.28);
    expect(z).toBeLessThan(0.51);
    expect(sim.state().joints).toMatchObject({ lift1: 0, cradle: 0 });
    sim.free();
  },
  30_000,
);

it('keeps still while the robot is disabled', () => {
  const sim = make({ x: -0.32, y: -1.45, heading: 0 }, loaded('yellow'));
  run(sim, undefined, 1);
  expect(sim.state().joints.turret).toBe(0);
  expect(sim.state().motorVelocity.launcher).toBeCloseTo(0);
  sim.free();
});
