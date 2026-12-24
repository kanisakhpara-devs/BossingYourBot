// Dev harness: back the Starter Bot up to the blue HIVE, fire one hopper POLLEN, and report where it lands.
// Usage: tsx --conditions=source scripts/try-score.ts [ticksPerSecond=2600] [y=0.3] [heading=0] [gaps…]
// gap: metres from the HIVE's near face (x = 0.59) to the robot's centre. Heading 0 points the launcher (out the
// back, body −x) straight at the HIVE; the up CELL is a V trough along x at y 0.39–0.5, z ~1.5–1.7.
import { readFileSync } from 'node:fs';
import { migrateRobot } from '@bossingyourbot/protocol';
import { DriveSim, initPhysics, robotMass } from '../src/index.js';

const dir = '../../apps/web/public/';
const robot = migrateRobot(
  JSON.parse(readFileSync(dir + 'samples/gobilda-mecanum-starterbot/robot.json', 'utf8')),
);
const shell = JSON.parse(readFileSync(dir + 'samples/gobilda-mecanum-starterbot/shell.json', 'utf8'));
const field = JSON.parse(readFileSync(dir + 'fields/biobuzz/collision.json', 'utf8')).meshes;
const [target = 2600, y = 0.3, heading = 0, ...gaps] = process.argv.slice(2).map(Number);
await initPhysics();

for (const gap of gaps.length ? gaps : [0.4, 0.6, 0.8, 1.0, 1.2, 1.5]) {
  const x = 0.59 + gap;
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  // the hopper spot [0.084, −0.035] in the body frame
  const sim = new DriveSim(
    robot,
    robotMass(robot),
    { x, y, heading },
    field,
    [
      {
        kind: 'pollen',
        color: 'yellow',
        p: [x + 0.084 * c + 0.035 * s, y + 0.084 * s - 0.035 * c, 0.075],
        r: 0.0355,
      },
    ],
    shell,
  );
  sim.setVelocity('launcher', target, { p: 40, i: 0, d: 0, f: 12.5 });
  for (let i = 0; i < 240; i++) sim.step();
  sim.setPowers({ windmill: 1 });
  let maxZ = 0;
  let down: number[] | undefined; // where it first comes back down through CELL-top height
  let prevZ = 0;
  for (let i = 0; i < 240 * 9; i++) {
    sim.step();
    const q = sim.state().pieces;
    maxZ = Math.max(maxZ, q[2]!);
    if (!down && prevZ >= 1.75 && q[2]! < 1.75) down = [q[0]!, q[1]!];
    prevZ = q[2]!;
    if (i === 240 * 6) sim.setPowers({}); // stop feeding once it has had time to go (a POLLEN can circle the hopper)
  }
  const [px, py, pz] = sim.state().pieces;
  const inHive = px! > 0.06 && px! < 0.59 && py! > -0.64 && py! < 0.51 && pz! > 0.8;
  console.log(
    `gap ${gap.toFixed(2)} m: peak ${maxZ.toFixed(2)} m, down through 1.75 m at ${down ? down.map((v) => v.toFixed(2)).join(', ') : '-'}, rests at ${[px, py, pz].map((v) => v!.toFixed(2)).join(', ')}` +
      `${inHive ? '  ← IN THE HIVE' : ''}  robot ${sim
        .state()
        .p.map((v) => v.toFixed(2))
        .join(
          ', ',
        )} heading ${sim.state().heading.toFixed(2)}  tilt ${((sim.state().hives[0]! * 180) / Math.PI).toFixed(0)}°`,
  );
}
