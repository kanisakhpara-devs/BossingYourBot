// Lifts, arms and claws of a robot that is only described by robot.json.
import { beforeAll, describe, expect, it } from 'vitest';
import { migrateRobot, type Robot } from '@bossingyourbot/protocol';
import { findMotor } from '@bossingyourbot/parts-library';
import { DriveSim, GRAVITY, initPhysics, type RobotShell } from './sim.js';
import { Hub } from './hub.js';
import { robotMass } from './robotMass.js';
import { testMecanum } from './testRobot.js';

beforeAll(() => initPhysics());

const est = <T>(value: T) => ({ value, origin: 'estimated' as const });
const SPOOL = 0.02; // m of lift per radian
const joint = (id: string, kind: 'revolute' | 'prismatic', rest: object) => ({
  id,
  kind,
  parent: 'chassis',
  child: id,
  source: 'manual',
  ...rest,
});

/** A lift that carries a claw in front of the robot, and an arm that turns about y at the back. */
function robot(over: Partial<Robot> = {}): Robot {
  const motor = (id: string) => ({
    id,
    kind: 'motor',
    model: 'gobilda-5203-2402-0019',
    hwName: id,
    direction: 'FORWARD',
    zeroPower: 'BRAKE',
  });
  const base = testMecanum();
  return migrateRobot({
    ...base,
    source: { kind: 'step', ref: 'test', importedAt: '2026-12-27' },
    parts: [
      {
        id: 'robot',
        name: 'robot',
        cadName: 'robot',
        mass: est(10),
        com: est([0, 0, 0.05]),
        inertia: est([0.1, 0.1, 0.2, 0, 0, 0]),
        material: 'aluminium',
        groupId: 'chassis',
        pose: { p: [0, 0, 0], q: [0, 0, 0, 1] },
      },
    ],
    actuators: [...base.actuators, motor('lift'), motor('arm')],
    joints: [
      joint('lift', 'prismatic', {
        origin: [0.3, 0, 0],
        axis: [0, 0, 1],
        limits: est([0, 0.5]),
        drive: { actuatorId: 'lift', perRad: SPOOL },
      }),
      joint('arm', 'revolute', {
        origin: [0, 0, 0.3],
        axis: [0, 1, 0],
        limits: est([-3, 3]),
        drive: { actuatorId: 'arm', perRad: 0.25 },
      }),
    ],
    grabs: [
      { id: 'claw', name: 'Claw', center: [0.3, 0, 0.04], radius: 0.05, jointId: 'lift', takes: ['pollen'] },
    ],
    controls: [
      { id: 'up', name: 'Lift up', button: 'dpad_up', action: { type: 'power', powers: { lift: 1 } } },
      { id: 'down', name: 'Lift down', button: 'dpad_down', action: { type: 'power', powers: { lift: -1 } } },
      { id: 'armUp', name: 'Arm up', button: 'x', action: { type: 'power', powers: { arm: -1 } } },
      { id: 'high', name: 'High', button: 'y', action: { type: 'goto', joints: { lift: 0.4, arm: 1 } } },
      { id: 'grab', name: 'Claw', button: 'a', action: { type: 'grab', grabId: 'claw' } },
    ],
    ...over,
  });
}

const shell: RobotShell = { positions: [0, 0, 0.1, 0.01, 0, 0.1, 0, 0.01, 0.1], indices: [0, 1, 2] };
const make = (r = robot(), at: [number, number, number] = [0.3, 0, 0.0355], s: RobotShell = shell) =>
  new DriveSim(
    r,
    robotMass(r),
    { x: 0, y: 0, heading: 0 },
    [],
    [{ kind: 'pollen', color: 'yellow', p: at, r: 0.0355 }],
    s,
  );
const run = (sim: DriveSim, seconds: number, ...pressed: string[]) => {
  sim.setPressed(new Set(pressed));
  for (let i = 0; i < seconds * 240; i++) sim.step();
};

describe('labelled robots', () => {
  it('a lift moves at its motor speed, stops at its limit and holds when let go', () => {
    const sim = make();
    run(sim, 0.25, 'up');
    const expected = findMotor('gobilda-5203-2402-0019').freeSpeed.value * SPOOL * 0.25;
    expect(sim.state().joints.lift).toBeCloseTo(expected, 3);
    run(sim, 0.5);
    expect(sim.state().joints.lift).toBeCloseTo(expected, 3);
    run(sim, 2, 'up');
    expect(sim.state().joints.lift).toBe(0.5);
  });

  it('gravity slows a loaded lift going up, speeds it going down, and a too heavy one cannot rise', () => {
    const loaded = (load: number) => {
      const r = robot();
      r.joints[0]!.drive!.carries = { mass: load / GRAVITY, com: [0.3, 0, 0] };
      return make(r);
    };
    const free = findMotor('gobilda-5203-2402-0019').freeSpeed.value * SPOOL;
    const stall = findMotor('gobilda-5203-2402-0019').stallTorque.value / SPOOL; // N at the lift
    const half = loaded(stall / 2);
    run(half, 0.2, 'up');
    expect(half.state().joints.lift).toBeCloseTo(free * 0.5 * 0.2, 3);
    const heavy = loaded(stall * 1.5);
    run(heavy, 0.5, 'high');
    expect(heavy.state().joints.lift).toBe(0);
  });

  it('an arm is hardest to lift when it is level', () => {
    const speedAt = (com: [number, number, number]) => {
      const r = robot();
      r.joints[1]!.drive!.carries = { mass: 2, com };
      const sim = make(r);
      run(sim, 1 / 240, 'armUp');
      return sim.state().joints.arm!;
    };
    // negative turns about +y lift the front
    const [level, upright] = [speedAt([0.3, 0, 0.3]), speedAt([0, 0, 0.6])];
    expect(upright).toBeLessThan(0);
    expect(level).toBeLessThan(0);
    expect(level).toBeGreaterThan(upright);
  });

  it('goes to a preset and stays exactly there', () => {
    const sim = make();
    run(sim, 0.1, 'high');
    run(sim, 2);
    expect(sim.state().joints).toMatchObject({ lift: 0.4, arm: 1 });
  });

  it('grabs a ball, carries it up while driving, and drops it', () => {
    const sim = make();
    run(sim, 0.1, 'grab');
    expect(sim.state().labelled).toMatchObject({ held: 1, on: ['grab'] });
    run(sim, 1, 'up');
    sim.setPowers({ frontLeft: -0.3, backLeft: -0.3, frontRight: 0.3, backRight: 0.3 });
    run(sim, 0.5);
    const s = sim.state();
    const [x, y, z] = sim.toBody([s.pieces[0]!, s.pieces[1]!, s.pieces[2]!]);
    expect(x).toBeCloseTo(0.3, 1);
    expect(y).toBeCloseTo(0, 1);
    expect(z).toBeCloseTo(0.54, 2);
    run(sim, 0.05, 'grab');
    run(sim, 1);
    expect(sim.state().labelled!.held).toBe(0);
    expect(sim.state().pieces[2]).toBeLessThan(0.1);
  });

  it("runs from a team's own code: a lift to a position, and a claw that takes the ball when its servo shuts", () => {
    const base = robot();
    const finger = joint('finger', 'revolute', {
      origin: [0.3, 0.05, 0.04],
      axis: [0, 0, 1],
      limits: est([0, 0.7]),
      drive: { actuatorId: 'claw', perRad: 1 },
    });
    const sim = make(
      robot({
        actuators: [
          ...base.actuators,
          {
            id: 'claw',
            kind: 'servo',
            model: 'axon-mini-mk2',
            hwName: 'claw',
            mode: 'standard',
            rangeRad: 0.7,
            pwm: [500, 2500],
            direction: 'FORWARD',
          },
        ] as Robot['actuators'],
        joints: [...base.joints, finger] as Robot['joints'],
        controls: [
          {
            id: 'grab',
            name: 'Claw',
            button: 'a',
            action: { type: 'grab', grabId: 'claw', fingers: { finger: [0, 0.7] } },
          },
        ] as Robot['controls'],
      }),
    );
    const hub = new Hub(sim);
    const code = (seconds: number, g: number, claw: number) => {
      const slides = {
        mode: 'RUN_TO_POSITION',
        p: 1,
        g,
        brake: true,
        resets: 0,
        k: [10, 3, 0, 0],
        kp: 10,
      } as const;
      hub.set({ m: { slides: { ...slides, k: [...slides.k] } }, s: { claw }, c: {} });
      for (let i = 0; i < seconds * 240; i++) {
        hub.step(true);
        sim.step();
      }
      return sim.state();
    };
    expect(code(0.6, 0, 1).labelled).toMatchObject({ held: 1, on: ['grab'] });
    // 537.7 ticks a turn, 2 cm of lift a radian
    const up = code(2, 1000, 1);
    expect(up.joints.lift).toBeCloseTo((1000 / 537.7) * 2 * Math.PI * SPOOL, 2);
    expect(up.pieces[2]).toBeCloseTo(0.04 + up.joints.lift!, 2);
    expect(hub.sense({}).m.slides![0]).toBeCloseTo(1000, -1.5);
    expect(code(0.6, 1000, 0).labelled!.held).toBe(0);
  });

  it('does not grab a ball that is out of reach', () => {
    const sim = make(robot(), [0.6, 0, 0.0355]);
    run(sim, 0.1, 'grab');
    expect(sim.state().labelled!.held).toBe(0);
  });

  it('a moving part pushes a ball', () => {
    // a plate on the lift, under a resting ball: the lift carries the ball up
    const h = 0.0;
    const plate = {
      joint: 'lift',
      positions: [0.2, -0.1, h, 0.4, -0.1, h, 0.4, 0.1, h, 0.2, 0.1, h],
      indices: [0, 1, 2, 0, 2, 3],
    };
    const sim = make(robot(), [0.3, 0.01, 0.0355], { ...shell, links: [plate] });
    run(sim, 0.4, 'up');
    const lift = sim.state().joints.lift!;
    expect(lift).toBeGreaterThan(0.2);
    expect(sim.state().pieces[2]! - lift).toBeGreaterThan(0.02);
    expect(sim.state().pieces[2]).toBeLessThan(1);
  });

  it('follows a chain of joints, and home() undoes point()', () => {
    const r = robot();
    r.joints[1]!.parent = 'lift';
    const sim = make(r);
    run(sim, 0.1, 'high');
    run(sim, 2);
    const p = sim.labelled!.point('arm', [0.1, 0, 0.3]);
    expect(p[0]).toBeCloseTo(0.1 * Math.cos(1), 5);
    expect(p[2]).toBeCloseTo(0.3 - 0.1 * Math.sin(1) + 0.4, 5);
    sim.labelled!.home('arm', p).forEach((v, i) => expect(v).toBeCloseTo([0.1, 0, 0.3][i]!, 9));
  });

  it('starts with the pre-loaded ball in its claw', () => {
    const r = robot();
    const sim = new DriveSim(
      r,
      robotMass(r),
      { x: 0.5, y: 0.2, heading: 1 },
      [],
      [{ kind: 'pollen', color: 'yellow', p: [0.3, 0, 0.04], r: 0.0355, onRobot: true }],
      shell,
    );
    expect(sim.state().labelled!.held).toBe(1);
  });

  it('does nothing while disabled', () => {
    const sim = make();
    sim.setPressed(undefined);
    for (let i = 0; i < 100; i++) sim.step();
    expect(sim.state().joints).toMatchObject({ lift: 0, arm: 0 });
  });
});
