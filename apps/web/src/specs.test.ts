import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { migrateRobot } from '@bossingyourbot/protocol';
import { robots } from './robots';
import { specsOf } from './specs';

it.each(robots.map((r) => [r.name, r.dir]))('%s has a drive, a weight and a size to show', (_name, dir) => {
  const robot = migrateRobot(
    JSON.parse(readFileSync(new URL(`../public/${dir}robot.json`, import.meta.url), 'utf8')),
  );
  const [drive, weight, size] = specsOf(robot).map(([value]) => value);
  expect(drive).toMatch(/^(Mecanum|Swerve)$/);
  expect(parseFloat(weight!.slice(1))).toBeGreaterThan(4);
  expect(parseFloat(weight!.slice(1))).toBeLessThan(19.1); // R103: 42 lb
  expect(size).toMatch(/^4\d × 4\d × \d\d cm$/); // fits in 18 in
});
