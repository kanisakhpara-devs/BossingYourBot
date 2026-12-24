import { describe, expect, it, beforeAll } from 'vitest';
import { findMotor } from '@bossingyourbot/parts-library';
import { motorOutput } from './motor.js';
import { wheelForce } from './wheel.js';
import { combineMassProps, boxInertia } from './massProps.js';
import { drivePowers, fieldToRobot } from './drive.js';
import { DriveSim, initPhysics, PHYSICS_HZ, PIECE, rotate, WALL_INNER } from './sim.js';
import { testMecanum } from './testRobot.js';
import type { Drivetrain } from '@bossingyourbot/protocol';

const m312 = findMotor('gobilda-5203-2402-0019');
const mass = {
  mass: 10,
  com: [0, 0, 0.06] as [number, number, number],
  inertia: [0.2, 0.2, 0.3] as [number, number, number],
};

describe('motor', () => {
  it('gives stall torque at zero speed and zero torque at free speed', () => {
    expect(motorOutput(m312, 1, 0, 12, 'BRAKE').torque).toBeCloseTo(m312.stallTorque.value, 6);
    expect(motorOutput(m312, 1, m312.freeSpeed.value, 12, 'BRAKE').torque).toBeCloseTo(0, 9);
  });
  it('brakes when stopped in BRAKE and coasts in FLOAT', () => {
    expect(motorOutput(m312, 0, 10, 12, 'BRAKE').torque).toBeLessThan(0);
    expect(motorOutput(m312, 0, 10, 12, 'FLOAT').torque).toBe(0);
  });
});

describe('mecanum wheel', () => {
  it('turns wheel torque τ into forward force τ/r plus an equal sideways force', () => {
    const g = {
      forward: [1, 0] as [number, number],
      rollerAngle: -Math.PI / 4,
      radius: 0.05,
      traction: false,
    };
    const s = wheelForce(g, 1, { contactVel: [0, 0], normal: 100, mu: 1, rollerMu: 0, lateralDamping: 0 });
    expect(s.force[0]).toBeCloseTo(20, 6);
    expect(s.force[1]).toBeCloseTo(-20, 6);
    expect(s.slipping).toBe(false);
  });
  it('caps the pushing force at μN', () => {
    const g = { forward: [1, 0] as [number, number], rollerAngle: 0, radius: 0.05, traction: false };
    const s = wheelForce(g, 100, { contactVel: [0, 0], normal: 10, mu: 0.5, rollerMu: 0, lateralDamping: 0 });
    expect(s.force[0]).toBeCloseTo(5, 6);
    expect(s.slipping).toBe(true);
  });
});

describe('mass properties', () => {
  it('adds the parallel-axis term', () => {
    const p = combineMassProps([
      { mass: 1, com: [1, 0, 0], inertia: boxInertia(1, [0, 0, 0]) },
      { mass: 1, com: [-1, 0, 0], inertia: boxInertia(1, [0, 0, 0]) },
    ]);
    expect(p.com).toEqual([0, 0, 0]);
    expect(p.inertia[2]).toBeCloseTo(2, 9); // Izz = Σ m d² = 2
    expect(p.inertia[0]).toBeCloseTo(0, 9);
  });
});

describe('built-in drive', () => {
  const r = testMecanum();
  const dt = r.mechanisms[0] as Drivetrain;
  it('drives all four motors at +1 for full forward (left side REVERSE, like team code)', () => {
    const p = drivePowers(dt, r.actuators, { forward: 1, left: 0, turn: 0 });
    for (const v of Object.values(p)) expect(v).toBeCloseTo(1, 9);
  });
  it('matches the usual strafe pattern (FL/BR one way, FR/BL the other)', () => {
    const p = drivePowers(dt, r.actuators, { forward: 0, left: 1, turn: 0 });
    expect(Math.sign(p.frontLeft!)).toBe(Math.sign(p.backRight!));
    expect(Math.sign(p.frontRight!)).toBe(Math.sign(p.backLeft!));
    expect(Math.sign(p.frontLeft!)).not.toBe(Math.sign(p.frontRight!));
  });
  it('rotates field-centric commands by the heading', () => {
    const c = fieldToRobot({ forward: 1, left: 0, turn: 0 }, Math.PI / 2);
    expect(c.forward).toBeCloseTo(0, 9);
    expect(c.left).toBeCloseTo(-1, 9);
  });
});

describe('DriveSim (Rapier)', () => {
  beforeAll(() => initPhysics());
  const run = (cmd: { forward: number; left: number; turn: number }, seconds: number, x0 = 0) => {
    const r = testMecanum();
    const sim = new DriveSim(r, mass, { x: x0, y: 0, heading: 0 });
    sim.setPowers(drivePowers(r.mechanisms[0] as Drivetrain, r.actuators, cmd));
    for (let i = 0; i < seconds * PHYSICS_HZ; i++) sim.step();
    const s = sim.state();
    sim.free();
    return s;
  };

  it('reality check: full forward reaches the theoretical top speed (free speed × radius) within 10%', () => {
    const theory = m312.freeSpeed.value * 0.052; // ≈ 1.70 m/s
    const s = run({ forward: 1, left: 0, turn: 0 }, 1.5, -1.5); // start at the back wall: 2 s would hit the far wall
    const speed = Math.hypot(s.v[0], s.v[1]);
    expect(speed).toBeGreaterThan(theory * 0.9);
    expect(speed).toBeLessThanOrEqual(theory * 1.001);
    expect(Math.abs(s.v[1])).toBeLessThan(0.02);
    console.log(`top speed ${speed.toFixed(3)} m/s vs theory ${theory.toFixed(3)} m/s`);
    expect(Math.abs(s.heading)).toBeLessThan(0.01);
  });

  it('strafes left without turning', () => {
    const s = run({ forward: 0, left: 1, turn: 0 }, 1);
    expect(s.p[1]).toBeGreaterThan(0.5);
    expect(Math.abs(s.p[0])).toBeLessThan(0.02);
    expect(Math.abs(s.heading)).toBeLessThan(0.01);
  });

  it('turns counter-clockwise in place', () => {
    const s = run({ forward: 0, left: 0, turn: 1 }, 0.5);
    expect(s.omegaZ).toBeGreaterThan(1);
    expect(Math.hypot(s.p[0], s.p[1])).toBeLessThan(0.02);
  });

  it('stops quickly on BRAKE', () => {
    const r = testMecanum();
    const sim = new DriveSim(r, mass);
    sim.setPowers(drivePowers(r.mechanisms[0] as Drivetrain, r.actuators, { forward: 1, left: 0, turn: 0 }));
    for (let i = 0; i < PHYSICS_HZ; i++) sim.step();
    sim.setPowers({});
    for (let i = 0; i < PHYSICS_HZ / 2; i++) sim.step();
    expect(Math.hypot(...sim.state().v)).toBeLessThan(0.05);
    sim.free();
  });
});

describe('field collisions', () => {
  beforeAll(() => initPhysics());
  // A 1.2 m cube as a triangle mesh, standing where the BIOBUZZ frame is (x −0.6…0.6).
  const cube = (() => {
    const p: number[] = [];
    for (const z of [0, 1.2]) for (const y of [-0.6, 0.6]) for (const x of [-0.6, 0.6]) p.push(x, y, z);
    const f = [
      0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7,
      5,
    ];
    return { name: 'cube', positions: p, indices: f };
  })();
  const driveFor = (x0: number, seconds: number, field: (typeof cube)[] = []) => {
    const r = testMecanum();
    const sim = new DriveSim(r, mass, { x: x0, y: 0, heading: 0 }, field);
    sim.setPowers(drivePowers(r.mechanisms[0] as Drivetrain, r.actuators, { forward: 1, left: 0, turn: 0 }));
    for (let i = 0; i < seconds * PHYSICS_HZ; i++) sim.step();
    const s = sim.state();
    sim.free();
    return s;
  };

  it('stops at the perimeter rails (inner face from field CAD)', () => {
    const s = driveFor(0, 2);
    expect(s.p[0]).toBeGreaterThan(WALL_INNER - 0.2 - 0.02); // collider half length is 0.2 m
    expect(s.p[0]).toBeLessThan(WALL_INNER - 0.2 + 0.01);
  });

  it('stops against a triangle-mesh field structure', () => {
    const s = driveFor(-1.5, 2, [cube]);
    expect(s.p[0]).toBeGreaterThan(-0.6 - 0.2 - 0.02);
    expect(s.p[0]).toBeLessThan(-0.6 - 0.2 + 0.01);
  });
});

describe('game pieces', () => {
  beforeAll(() => initPhysics());
  const pollen = (x: number, y: number, z: number) => ({
    kind: 'pollen' as const,
    color: 'yellow' as const,
    p: [x, y, z] as [number, number, number],
    r: 0.0355,
  });

  it('a dropped POLLEN comes to rest on the tiles', () => {
    const sim = new DriveSim(testMecanum(), mass, { x: -1.5, y: 0, heading: 0 }, [], [pollen(1, 1, 0.5)]);
    for (let i = 0; i < 3 * PHYSICS_HZ; i++) sim.step();
    const [x, y, z] = sim.state().pieces;
    expect(z).toBeCloseTo(0.0355, 2);
    expect(Math.hypot(x! - 1, y! - 1)).toBeLessThan(0.05);
    sim.free();
  });

  it('bounces back to restitution² of the height it fell', () => {
    const sim = new DriveSim(testMecanum(), mass, { x: -1.5, y: 0, heading: 0 }, [], [pollen(1, 1, 1.0355)]);
    let [low, top] = [false, 0];
    for (let i = 0; i < PHYSICS_HZ; i++) {
      sim.step();
      const z = sim.state().pieces[2]! - 0.0355;
      low ||= z < 0.02;
      if (low) top = Math.max(top, z);
    }
    expect(top).toBeGreaterThan(PIECE.restitution ** 2 * 0.8); // a little less than ideal: air drag
    expect(top).toBeLessThan(PIECE.restitution ** 2 * 1.05);
    sim.free();
  });

  it('a ball shot over the wall lands outside and stops, instead of falling forever', () => {
    const sim = new DriveSim(testMecanum(), mass, { x: -1.5, y: 0, heading: 0 }, [], [pollen(1.5, 0, 1)]);
    sim.world.bodies
      .getAll()
      .find((b) => Math.abs(b.translation().x - 1.5) < 1e-6)!
      .setLinvel({ x: 4, y: 0, z: 2 }, true);
    for (let i = 0; i < 15 * PHYSICS_HZ; i++) sim.step();
    const [x, , z] = sim.state().pieces;
    expect(x).toBeGreaterThan(3);
    expect(z).toBeCloseTo(0.0355, 2);
    expect(sim.pieceSpeed(0)).toBeLessThan(0.01);
    sim.free();
  });

  it('a rolling ball turns by distance ÷ radius, slows down and stops', () => {
    const sim = new DriveSim(testMecanum(), mass, { x: -1.5, y: 1, heading: 0 }, [], [pollen(-1, 0, 0)]);
    const ball = sim.world.bodies.getAll().find((b) => Math.abs(b.translation().x + 1) < 1e-6)!;
    ball.setLinvel({ x: 0.5, y: 0, z: 0 }, true);
    ball.setAngvel({ x: 0, y: 0.5 / 0.0355, z: 0 }, true);
    for (let i = 0; i < PHYSICS_HZ / 10; i++) sim.step();
    const { pieces, pieceTurns } = sim.state();
    const [x, y, z, w] = pieceTurns as [number, number, number, number];
    const mark = rotate({ x, y, z, w }, [0, 0, 1]); // was on top; rolling along +x carries it over the front
    expect(Math.atan2(mark[0], mark[2])).toBeCloseTo((pieces[0]! + 1) / 0.0355, 1);
    for (let i = 0; i < 5 * PHYSICS_HZ; i++) sim.step();
    expect(sim.pieceSpeed(0)).toBeLessThan(0.001);
    const rolled = sim.state().pieces[0]! + 1;
    expect(rolled).toBeGreaterThan(0.2);
    expect(rolled).toBeLessThan(0.8);
    sim.free();
  });

  it('the robot pushes a ball it drives into', () => {
    const robot = testMecanum();
    const dt = robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;
    const sim = new DriveSim(robot, mass, { x: -1, y: 0, heading: 0 }, [], [pollen(-0.5, 0, 0)]);
    sim.setPowers(drivePowers(dt, robot.actuators, { forward: 0.5, left: 0, turn: 0 }));
    for (let i = 0; i < 1.5 * PHYSICS_HZ; i++) sim.step();
    expect(sim.state().pieces[0]).toBeGreaterThan(-0.3);
    expect(sim.state().p[0]).toBeGreaterThan(-0.5); // the ball barely slows a 10 kg robot
    sim.free();
  });
});
