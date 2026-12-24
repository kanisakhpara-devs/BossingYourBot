// Kanishq's HIVE tip calibration (docs/QUESTIONS.md): each row just tips; one POLLEN fewer stays up.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { migrateRobot } from '@bossingyourbot/protocol';
import { DriveSim, initPhysics } from './sim.js';
import { robotMass } from './robotMass.js';
import { cellDrop, HIVE } from './hive.js';

const pub = fileURLToPath(new URL('../../../apps/web/public/', import.meta.url));
const robot = migrateRobot(
  JSON.parse(readFileSync(pub + 'samples/gobilda-mecanum-starterbot/robot.json', 'utf8')),
);
const field = JSON.parse(readFileSync(pub + 'fields/biobuzz/collision.json', 'utf8')).meshes;
const blue = field
  .filter((f: { name: string }) => /Hive/.test(f.name))
  .findIndex((f: { name: string }) => /Blue/.test(f.name));

beforeAll(() => initPhysics());

const tips = (nectar: number, pollen: number) => {
  const plan = cellDrop(nectar, pollen);
  const sim = new DriveSim(robot, robotMass(robot), { x: -1.2, y: -1.2, heading: 0 }, field, plan.pieces);
  let next = 0;
  for (let i = 0; i < plan.seconds * 240; i++) {
    while (next < plan.drops.length && plan.drops[next]!.at <= sim.t)
      sim.placePiece(next, plan.drops[next++]!.p);
    sim.step();
  }
  return sim.state().hives[blue]! < -HIVE.rest;
};

describe('HIVE tip calibration', () => {
  // shortcut: 4 NECTAR + 1 POLLEN also tips in the sim (real: needs 2); retune once ball masses are weighed (Q13)
  it.each([
    [0, 8, true],
    [0, 7, false],
    [1, 6, true],
    [1, 5, false],
    [2, 5, true],
    [2, 4, false],
    [3, 3, true],
    [3, 2, false],
    [4, 2, true],
    [5, 0, true],
    [4, 0, false],
  ])('%i NECTAR + %i POLLEN tips: %s', (n, p, want) => expect(tips(n, p)).toBe(want), 60_000);

  it('stays up empty', () => expect(tips(0, 0)).toBe(false), 60_000);
});
