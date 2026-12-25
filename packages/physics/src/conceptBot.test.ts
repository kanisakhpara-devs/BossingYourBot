// Concept Bot 1 as shipped (robot.json, no shell): it starts legally, drives, and pushes balls instead of swallowing them.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { migrateRobot, type Drivetrain } from '@bossingyourbot/protocol';
import { drivePowers } from './drive.js';
import { snapToWall, startProblems } from './match.js';
import { robotMass } from './robotMass.js';
import { DriveSim, initPhysics } from './sim.js';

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
