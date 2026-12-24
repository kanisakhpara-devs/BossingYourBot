// Dev harness: how consistent is the Starter Bot's windmill → launcher feed? Spins the launcher up first (as
// goBILDA's code does), then runs the windmill on one POLLEN placed in the hopper with a few mm of jitter.
// Usage: tsx --conditions=source scripts/feed-stats.ts [runs=20] [ticksPerSecond=1750]
import { readFileSync } from 'node:fs';
import { migrateRobot } from '@bossingyourbot/protocol';
import { DriveSim, initPhysics, PIECE, robotMass, SQUASH } from '../src/index.js';

const dir = '../../apps/web/public/samples/gobilda-mecanum-starterbot/';
const robot = migrateRobot(JSON.parse(readFileSync(dir + 'robot.json', 'utf8')));
const lr = robot.rollers.find((r) => r.id === 'launcher');
if (lr && process.env.LAUNCHER_R) lr.radius.value = Number(process.env.LAUNCHER_R);
if (lr && process.env.LAUNCHER_K) lr.stiffness.value = Number(process.env.LAUNCHER_K);
if (lr && process.env.LAUNCHER_MU) lr.friction.value = Number(process.env.LAUNCHER_MU);
if (process.env.SHELL_MU) SQUASH.friction = Number(process.env.SHELL_MU);
if (process.env.SHELL_K) SQUASH.stiffness = Number(process.env.SHELL_K);
if (process.env.BALL_M) PIECE.mass.pollen = Number(process.env.BALL_M);
const shell = JSON.parse(readFileSync(dir + 'shell.json', 'utf8'));
const [runs = 20, target = 1750] = process.argv.slice(2).map(Number);
await initPhysics();

let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const rows: string[] = [];
let ok = 0;
for (let k = 0; k < runs; k++) {
  const p: [number, number, number] = [0.084 + 0.004 * rand(), -0.035 + 0.004 * rand(), 0.075];
  const sim = new DriveSim(
    robot,
    robotMass(robot),
    { x: 0, y: 0, heading: 0 },
    [],
    [{ kind: 'pollen', color: 'yellow', p, r: 0.0355 }],
    shell,
  );
  sim.setVelocity('launcher', target, { p: 40, i: 0, d: 0, f: 12.5 });
  for (let i = 0; i < 240; i++) sim.step();
  sim.setPowers({ windmill: 1 });
  let prev = sim.state().pieces.slice(0, 3);
  let exit: number[] | undefined;
  const t0 = sim.t;
  let maxSpeed = 0;
  for (let i = 0; i < 240 * 2.5 && !exit; i++) {
    sim.step();
    const q = sim.state().pieces.slice(0, 3);
    const v = q.map((x, j) => (x - prev[j]!) * 240);
    prev = q;
    maxSpeed = Math.max(maxSpeed, Math.hypot(...v));
    if (process.env.TRACE_K && +process.env.TRACE_K === k && i % 2 === 0)
      console.log(
        (sim.t - t0).toFixed(3),
        'p',
        q.map((x) => x.toFixed(4)).join(','),
        'v',
        v.map((x) => x.toFixed(2)).join(','),
        sim
          .state()
          .rollers.map((r) => r.id + ':' + r.omega.toFixed(0) + '/' + r.angle.toFixed(2))
          .filter((s) => /wind|launch/.test(s))
          .join(' '),
      );
    if (q[2]! > 0.45) exit = v;
  }
  const t = sim.t - t0;
  if (!exit) {
    rows.push(`${k}: STALL (no launch in 2.5 s), max speed ${maxSpeed.toFixed(1)}`);
    continue;
  }
  const speed = Math.hypot(...exit);
  const angle = (Math.atan2(exit[2]!, -exit[0]!) * 180) / Math.PI;
  const fling = speed > 12;
  if (!fling) ok++;
  rows.push(
    `${k}: ${fling ? 'FLING ' : ''}t=${t.toFixed(2)}s speed ${speed.toFixed(2)} m/s angle ${angle.toFixed(0)}° side ${exit[1]!.toFixed(2)}`,
  );
}
console.log(rows.join('\n'));
console.log(`clean launches ${ok}/${runs}`);
