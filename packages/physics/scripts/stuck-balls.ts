// Dev harness: rams each side of the Starter Bot into a ball lying against the wall, lets go, and reports balls that
// ended up inside the frame, robots that creep with no command, and robots the squashed ball kicked off the wall.
// Usage: tsx --conditions=source scripts/stuck-balls.ts
import { readFileSync } from 'node:fs';
import { migrateRobot, type Drivetrain } from '@bossingyourbot/protocol';
import { DriveSim, drivePowers, initPhysics, robotMass, WALL_INNER } from '../src/index.js';

const dir = '../../apps/web/public/samples/gobilda-mecanum-starterbot/';
const robot = migrateRobot(JSON.parse(readFileSync(dir + 'robot.json', 'utf8')));
const shell = JSON.parse(readFileSync(dir + 'shell.json', 'utf8'));
await initPhysics();
const dt = robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;
const sides = {
  front: { heading: 0, forward: 1, left: 0 },
  back: { heading: Math.PI, forward: -1, left: 0 },
  left: { heading: -Math.PI / 2, forward: 0, left: 1 },
  right: { heading: Math.PI / 2, forward: 0, left: -1 },
};
const r = 0.0355;
const sim = new DriveSim(
  robot,
  robotMass(robot),
  { x: 0, y: 0, heading: 0 },
  [],
  [{ kind: 'pollen', color: 'yellow', p: [1, 1, r], r }],
  shell,
);
const go = (forward: number, left: number, turn: number, seconds: number) => {
  sim.setPowers(drivePowers(dt, robot.actuators, { forward, left, turn }));
  for (let i = 0; i < seconds * 240; i++) {
    sim.step();
    kick = Math.max(kick, -sim.state().v[0]); // every ram drives toward +x
  }
};
let kick = 0;
let [stuck, creeps, kicks, worst, n] = [0, 0, 0, 0, 0];
const t0 = performance.now();
for (const [side, s] of Object.entries(sides))
  for (const turn of [0, 0.3])
    for (let mm = -200; mm <= 200; mm += 25) {
      sim.reset(0.9, 0, s.heading);
      sim.placePiece(0, [WALL_INNER - r, mm / 1000, r]);
      kick = 0;
      go(s.forward, s.left, 0, 1);
      go(s.forward, s.left, turn, 1);
      go(0, 0, 0, 0.7);
      const a = sim.state();
      go(0, 0, 0, 0.3);
      const b = sim.state();
      const [c, k] = [Math.cos(b.heading), Math.sin(b.heading)];
      const [dx, dy] = [b.pieces[0]! - b.p[0], b.pieces[1]! - b.p[1]];
      const [x, y] = [c * dx + k * dy, -k * dx + c * dy];
      const creep = (Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) / 0.3) * 1000;
      const inside = Math.abs(x) < 0.2 && Math.abs(y) < 0.2;
      n++;
      if (inside) stuck++;
      if (creep > 1) creeps++;
      if (kick > 0.5) kicks++;
      worst = Math.max(worst, kick);
      if (inside || creep > 1 || kick > 0.5)
        console.log(
          `${side} turn ${turn} offset ${mm} mm: ball ${[x, y, b.pieces[2]!].map((v) => v.toFixed(3))} creep ${creep.toFixed(1)} mm/s kick ${kick.toFixed(2)} m/s`,
        );
    }
const ms = (performance.now() - t0) / sim.t;
console.log(
  `${n} rams: ball inside the frame ${stuck}, creeping ${creeps}, kicked ${kicks}, worst ${worst.toFixed(2)} m/s (${ms.toFixed(0)} ms per simulated second)`,
);
