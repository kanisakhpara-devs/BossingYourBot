// Dev harness: drop NECTAR and POLLEN into the blue HIVE's up CELL and report whether it tips.
// Usage: tsx --conditions=source scripts/try-hive.ts <nectar> <pollen> [comHeight] [mass]
import { readFileSync } from 'node:fs';
import { migrateRobot } from '@bossingyourbot/protocol';
import { cellDrop, DriveSim, HIVE, initPhysics, robotMass } from '../src/index.js';

const dir = '../../apps/web/public/';
const robot = migrateRobot(
  JSON.parse(readFileSync(dir + 'samples/gobilda-mecanum-starterbot/robot.json', 'utf8')),
);
const field = JSON.parse(readFileSync(dir + 'fields/biobuzz/collision.json', 'utf8')).meshes;
const [n, p, h, m] = process.argv.slice(2).map(Number);
if (h) HIVE.comHeight = h;
if (m) HIVE.mass = m;
await initPhysics();
const plan = cellDrop(n!, p!);
const sim = new DriveSim(robot, robotMass(robot), { x: -1.2, y: -1.2, heading: 0 }, field, plan.pieces);
const blue = field
  .filter((f: { name: string }) => /Hive/.test(f.name))
  .findIndex((f: { name: string }) => /Blue/.test(f.name));
const deg = () => (sim.state().hives[blue]! * 180) / Math.PI;
let next = 0;
for (let i = 0; i < plan.seconds * 240; i++) {
  while (next < plan.drops.length && plan.drops[next]!.at <= sim.t)
    sim.placePiece(next, plan.drops[next++]!.p);
  sim.step();
  if (i % 72 === 0) {
    const q = sim.state().pieces;
    const inCell = plan.pieces.filter((_, k) => q[3 * k + 2]! > 1.1).length;
    console.log(sim.t.toFixed(2), deg().toFixed(1), 'in cell', inCell);
  }
}
console.log(`${n} nectar + ${p} pollen: ${deg().toFixed(1)}° → ${deg() < -30 ? 'TIPS' : 'stays'}`);
