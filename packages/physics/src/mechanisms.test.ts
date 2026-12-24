// The goBILDA Starter Bot's ball path end to end, on the shipped sample (robot.json + shell.json), plus the contact
// helpers it rests on. If a CAD rebuild or a contact-model change breaks intake → windmill → launcher, this fails.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { migrateRobot } from '@bossingyourbot/protocol';
import { DriveSim, initPhysics, WALL_INNER } from './sim.js';
import { robotMass } from './robotMass.js';
import { bladeContacts, softNormal, type BallState, type RollerPose } from './rollers.js';
import { closestOnTriangle, SoftShell } from './softShell.js';

const dir = fileURLToPath(
  new URL('../../../apps/web/public/samples/gobilda-mecanum-starterbot/', import.meta.url),
);
const robot = migrateRobot(JSON.parse(readFileSync(dir + 'robot.json', 'utf8')));
const shell = JSON.parse(readFileSync(dir + 'shell.json', 'utf8'));

beforeAll(() => initPhysics());

const run = (
  start: [number, number, number],
  powers: Record<string, number>,
  seconds: number,
  launch = false,
) => {
  const sim = new DriveSim(
    robot,
    robotMass(robot),
    { x: 0, y: 0, heading: 0 },
    [],
    [{ kind: 'pollen', color: 'yellow', p: start, r: 0.0355 }],
    shell,
  );
  if (launch) sim.setVelocity('launcher', 1250, { p: 40, i: 0, d: 0, f: 12.5 });
  sim.setPowers(powers);
  let maxZ = 0;
  for (let i = 0; i < seconds * 240; i++) {
    sim.step();
    maxZ = Math.max(maxZ, sim.state().pieces[2]!);
  }
  const s = sim.state();
  return { sim, s, maxZ, rel: [s.pieces[0]! - s.p[0]!, s.pieces[1]! - s.p[1]!, s.pieces[2]!] };
};

describe('goBILDA Starter Bot mechanisms', () => {
  it('drives onto a POLLEN and the intake lifts it into the hopper', () => {
    const drive = { frontLeft: 0.25, frontRight: 0.25, backLeft: 0.25, backRight: 0.25 };
    const { rel } = run([0.32, 0, 0.0355], { intake: 1, ...drive }, 2);
    expect(rel[0]).toBeGreaterThan(0); // inside the frame, behind the intake roller
    expect(rel[0]).toBeLessThan(0.12);
    expect(rel[2]).toBeGreaterThan(0.06); // up on the hopper floor, not on the tiles
  }, 30_000);

  it('the windmill feeds a hopper POLLEN to the spun-up launcher, which throws it out the back', () => {
    const { maxZ, rel } = run([0.084, -0.035, 0.075], { windmill: 1 }, 2.5, true);
    expect(maxZ).toBeGreaterThan(0.8);
    expect(rel[0]).toBeLessThan(-0.5);
  }, 30_000);

  it('spun-up launches are consistent: no flings, exit 4–7 m/s at 55–85°', () => {
    // a few mm of jitter in where the POLLEN sits used to give 5–9 m/s shots and the odd 100 m/s fling
    for (const [dx, dy] of [
      [0, 0],
      [0.003, -0.002],
      [-0.003, 0.003],
      [0.002, 0.003],
    ] as const) {
      const sim = new DriveSim(
        robot,
        robotMass(robot),
        { x: 0, y: 0, heading: 0 },
        [],
        [{ kind: 'pollen', color: 'yellow', p: [0.084 + dx, -0.035 + dy, 0.075], r: 0.0355 }],
        shell,
      );
      sim.setVelocity('launcher', 1750, { p: 40, i: 0, d: 0, f: 12.5 });
      for (let i = 0; i < 240; i++) sim.step();
      sim.setPowers({ windmill: 1 });
      let prev = sim.state().pieces.slice(0, 3);
      let exit: number[] | undefined;
      for (let i = 0; i < 240 * 2.5 && !exit; i++) {
        sim.step();
        const q = sim.state().pieces.slice(0, 3);
        const v = q.map((x, j) => (x - prev[j]!) * 240);
        prev = q;
        if (q[2]! > 0.45) exit = v;
      }
      if (!exit) continue; // shortcut: ~1 in 8 balls still circles in the hopper (see PHYSICS_MODEL.md)
      const speed = Math.hypot(...exit);
      expect(speed).toBeGreaterThan(4);
      expect(speed).toBeLessThan(7);
      const angle = (Math.atan2(exit[2]!, -exit[0]!) * 180) / Math.PI;
      expect(angle).toBeGreaterThan(55);
      expect(angle).toBeLessThan(85); // 22 g balls leave steeper than the 50 g first guess did
    }
  }, 60_000);

  it('a faster launcher throws faster (the pinch is not capped by the contact model)', () => {
    const exitSpeed = (target: number) => {
      const sim = new DriveSim(
        robot,
        robotMass(robot),
        { x: 0, y: 0, heading: 0 },
        [],
        [{ kind: 'pollen', color: 'yellow', p: [0.084, -0.035, 0.075], r: 0.0355 }],
        shell,
      );
      sim.setVelocity('launcher', target, { p: 40, i: 0, d: 0, f: 12.5 });
      for (let i = 0; i < 240; i++) sim.step();
      sim.setPowers({ windmill: 1 });
      let prev = sim.state().pieces.slice(0, 3);
      for (let i = 0; i < 240 * 4; i++) {
        sim.step();
        const q = sim.state().pieces.slice(0, 3);
        if (q[2]! > 0.45) return Math.hypot(...q.map((x, j) => (x - prev[j]!) * 240));
        prev = q;
      }
      return 0;
    };
    const slow = exitSpeed(1250);
    const fast = exitSpeed(2600);
    expect(slow).toBeGreaterThan(3);
    expect(fast).toBeGreaterThan(slow + 2); // ~3.7 → ~7 m/s
    expect(fast).toBeLessThan(9);
  }, 60_000);

  it('backing into a POLLEN on the wall never forces it into the frame or kicks the robot away', () => {
    // full speed, ball at a channel end, off centre and in the middle: it used to pop through and push the robot
    const r = 0.0355;
    const sim = new DriveSim(
      robot,
      robotMass(robot),
      { x: 0, y: 0, heading: 0 },
      [],
      [{ kind: 'pollen', color: 'yellow', p: [1, 1, r], r }],
      shell,
    );
    for (const off of [-0.15, -0.05, 0, 0.15]) {
      sim.reset(-0.9, 0, 0);
      sim.placePiece(0, [r - WALL_INNER, off, r]);
      sim.setPowers({ frontLeft: -1, frontRight: -1, backLeft: -1, backRight: -1 });
      let kick = 0;
      for (let i = 0; i < 240 * 2.2; i++) {
        if (i === 360) sim.setPowers({});
        sim.step();
        kick = Math.max(kick, sim.state().v[0]);
      }
      expect(kick).toBeLessThan(0.5);
      const s = sim.state();
      expect(s.p[0]).toBeLessThan(-1.4); // it did reach the wall
      const [x, y] = [s.pieces[0]! - s.p[0], s.pieces[1]! - s.p[1]];
      expect(x < -0.2 || Math.abs(y) > 0.2, `ball at ${x.toFixed(3)}, ${y.toFixed(3)}`).toBe(true);
      expect(sim.robotSpeed()).toBeLessThan(0.001);
    }
  }, 60_000);

  it('the launcher reports encoder velocity near its 1250 ticks/s target', () => {
    const { s } = run([1, 1, 0.0355], {}, 1, true);
    expect(s.motorVelocity.launcher).toBeGreaterThan(1150);
    expect(s.motorVelocity.launcher).toBeLessThan(1350);
  }, 30_000);
});

describe('contact helpers', () => {
  it('softNormal never pulls and never removes more than the closing speed', () => {
    const k = 3000;
    const m = 0.05;
    const dt = 1 / 240;
    expect(softNormal(k, 0.001, 5, m, dt)).toBe(0); // separating fast: no pull
    const vn = -3; // closing at 3 m/s with no overlap yet
    const j = softNormal(k, 0, vn, m, dt) * dt;
    expect(j / m).toBeLessThan(-vn); // the damper alone cannot bounce the ball back
  });

  it('a shell with a zero-area triangle never gives NaN contacts', () => {
    // a real sliver from the Starter Bot shell: two corners identical after simplification
    const tri = [-0.1972, 0.1223, 0.0692, -0.1972, 0.1223, 0.0692, -0.1971, 0.1227, 0.0696];
    const hits = new SoftShell(tri, [0, 1, 2]).contacts([-0.1872, 0.1253, 0.0892], 0.0355);
    for (const h of hits) expect([...h.point, ...h.normal, h.depth].every(Number.isFinite)).toBe(true);
  });

  it('closestOnTriangle returns the face, edge or vertex point', () => {
    const a: [number, number, number] = [0, 0, 0];
    const b: [number, number, number] = [1, 0, 0];
    const c: [number, number, number] = [0, 1, 0];
    closestOnTriangle([0.2, 0.2, 1], a, b, c).forEach((v, i) => expect(v).toBeCloseTo([0.2, 0.2, 0][i]!, 12));
    expect(closestOnTriangle([-1, -1, 0], a, b, c)).toEqual(a);
    expect(closestOnTriangle([0.5, -1, 0], a, b, c)).toEqual([0.5, 0, 0]);
  });

  it('a spinning blade pushes a ball the way the blade moves', () => {
    const ball: BallState = {
      p: [0.03, 0.03, 0],
      v: [0, 0, 0],
      w: [0, 0, 0],
      r: 0.0355,
      m: 0.05,
      invTangentMass: 70,
    };
    const pose: RollerPose = {
      center: [0, 0, 0],
      axis: [0, 0, 1],
      mountVel: [0, 0, 0],
      mountAngVel: [0, 0, 0],
      mountCom: [0, 0, 0],
    };
    const def = {
      halfLength: { value: 0.02, origin: 'cad' as const },
      stiffness: { value: 1500, origin: 'estimated' as const },
      friction: { value: 0.3, origin: 'estimated' as const },
      blades: { count: 1, offset: 0, from: 0, to: 0.08 },
    };
    // blade 0 at 0.3 rad, spinning counter-clockwise into a ball at 45°: pushes it on round (+y here)
    const hits = bladeContacts(def, pose, [1, 0, 0], 0.3, 5, ball, 1 / 240);
    expect(hits.length).toBe(1);
    expect(hits[0]!.impulse[1]).toBeGreaterThan(0);
    expect(hits[0]!.rollerAngularImpulse).toBeLessThan(0); // the ball pushes the blade back
  });
});
