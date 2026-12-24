// Dev harness: drop one ball near the robot and run its mechanisms; prints where the ball goes.
// Usage: tsx --conditions=source scripts/try-mech.ts <x> <y> <z> <powers json> [seconds]
import { readFileSync } from 'node:fs';
import { migrateRobot } from '@bossingyourbot/protocol';
import { DriveSim, initPhysics, robotMass } from '../src/index.js';
const dir = '../../apps/web/public/samples/gobilda-mecanum-starterbot/';
const robot = migrateRobot(JSON.parse(readFileSync(dir + 'robot.json', 'utf8')));
// LAUNCHER_R=<m> overrides the launcher contact radius (squeeze experiments)
const lr = robot.rollers.find((r) => r.id === 'launcher');
if (lr && process.env.LAUNCHER_R) lr.radius.value = Number(process.env.LAUNCHER_R);
const shell = JSON.parse(readFileSync(dir + 'shell.json', 'utf8'));
const [x, y, z, pw, secs] = process.argv.slice(2);
await initPhysics();
const sim = new DriveSim(
  robot,
  robotMass(robot),
  { x: 0, y: 0, heading: 0 },
  [],
  [{ kind: 'pollen', color: 'yellow', p: [+x!, +y!, +z!], r: 0.0355 }],
  shell,
);
const powers = JSON.parse(pw ?? '{}');
const vel = powers.launcherVel;
if (vel) sim.setVelocity('launcher', vel, { p: 40, i: 0, d: 0, f: 12.5 });
sim.setPowers(powers);
let maxZ = 0;
const T = Number(secs ?? 2);
for (let i = 0; i < T * 240; i++) {
  sim.step();
  const s = sim.state();
  maxZ = Math.max(maxZ, s.pieces[2]!);
  if (i % 24 === 0)
    console.log(
      s.t.toFixed(2),
      s.pieces.map((v) => v.toFixed(3)).join(','),
      'robot',
      s.p.map((v) => v.toFixed(3)).join(','),
      s.rollers.map((r) => `${r.id}:${r.omega.toFixed(0)}`).join(' '),
    );
}
console.log('maxZ', maxZ.toFixed(3));
