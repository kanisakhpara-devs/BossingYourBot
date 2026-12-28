import { beforeAll, describe, expect, it } from 'vitest';
import type { HubCommand, MotorCommand } from '@bossingyourbot/protocol';
import { matchHardware } from './hardwareNames.js';
import { Hub } from './hub.js';
import { robotMass } from './robotMass.js';
import { DriveSim, initPhysics } from './sim.js';
import { testMecanum } from './testRobot.js';

beforeAll(() => initPhysics());

const motor = (change: Partial<MotorCommand> = {}): MotorCommand => ({
  mode: 'RUN_WITHOUT_ENCODER',
  p: 0,
  g: 0,
  brake: true,
  resets: 0,
  k: [10, 3, 0, 0],
  kp: 10,
  ...change,
});
const mass = { mass: 10, com: [0, 0, 0.08], inertia: [0.2, 0.2, 0.3] } as ReturnType<typeof robotMass>;
function start() {
  const sim = new DriveSim(testMecanum(), mass);
  const hub = new Hub(sim);
  const run = (seconds: number, m: HubCommand['m'], enabled = true) => {
    hub.set({ m, s: {}, c: {} });
    for (let t = 0; t < seconds; t += sim.dt) {
      hub.step(enabled);
      sim.step();
    }
    return hub.sense({});
  };
  return { sim, run };
}
/** The way the shafts turn to go forward: the left ones are mirrored. */
const forward = (change: Partial<MotorCommand>, p = 0.5) => ({
  front_left: motor({ ...change, p: -p }),
  back_left: motor({ ...change, p: -p }),
  front_right: motor({ ...change, p }),
  back_right: motor({ ...change, p }),
});

describe('hub', () => {
  it('drives forward when the shafts turn that way, and counts it on the encoders', () => {
    const { sim, run } = start();
    const { m } = run(1, forward({}));
    expect(sim.state().p[0]).toBeGreaterThan(0.4);
    expect(Math.abs(sim.state().p[1])).toBeLessThan(0.02);
    // distance ÷ wheel circumference × 537.7 ticks
    const ticks = (sim.state().p[0] / (2 * Math.PI * 0.052)) * 537.7;
    expect(m.front_right![0]).toBeCloseTo(ticks, -1.5);
    expect(m.front_left![0]).toBeCloseTo(-ticks, -1.5);
    expect(m.front_right![1]).toBeGreaterThan(500);
  });

  it('takes a newly picked motor at once, though the code says nothing new', () => {
    const hub = new Hub(new DriveSim(testMecanum(), mass));
    hub.set({ m: { front_left: motor() }, s: {}, c: {} });
    expect(hub.uses()[0]!.to).toHaveLength(1);
    hub.choose({ front_left: [] });
    expect(hub.uses()[0]!.to).toEqual([]);
  });

  it('resets an encoder where it is', () => {
    const { run } = start();
    expect(run(0.5, forward({})).m.front_right![0]).toBeGreaterThan(100);
    const { m } = run(0.02, forward({ mode: 'STOP_AND_RESET_ENCODER', resets: 1 }, 0));
    expect(Math.abs(m.front_right![0])).toBeLessThan(60);
    expect(m.front_right![2]).toBe(1);
  });

  it('runs to a position and stays there', () => {
    const { run } = start();
    const go = (g: number) => {
      const m = forward({ mode: 'RUN_TO_POSITION' }, 0.6);
      for (const [name, c] of Object.entries(m)) c.g = name.includes('left') ? -g : g;
      return m;
    };
    const { m } = run(3, go(1000));
    expect(Math.abs(m.front_right![0] - 1000)).toBeLessThan(20);
    expect(Math.abs(m.back_left![0] + 1000)).toBeLessThan(20);
  });

  it('holds a speed', () => {
    const { run } = start();
    const m = forward({ mode: 'RUN_USING_ENCODER' }, 0);
    for (const [name, c] of Object.entries(m)) c.v = name.includes('left') ? -800 : 800;
    expect(Math.abs(run(2, m).m.front_right![1] - 800)).toBeLessThan(40);
  });

  it('stands still between the periods of a match', () => {
    const { sim, run } = start();
    run(1, forward({}), false);
    expect(Math.abs(sim.state().p[0])).toBeLessThan(0.01);
  });

  it('turns a motor that the robot does not have, so that code waiting for it goes on', () => {
    const { run } = start();
    const { m } = run(3, { shooter: motor({ mode: 'RUN_USING_ENCODER', v: 1800, k: [10, 0, 0, 12] }) });
    expect(m.shooter![1]).toBeGreaterThan(1500);
  });
});

describe('matchHardware', () => {
  const robot = testMecanum();
  const motors = (...names: string[]) =>
    matchHardware(Object.fromEntries(names.map((n) => [n, 'motor'])), robot);

  it.each([
    [['front_left', 'front_right', 'back_left', 'back_right']], // BossBotix
    [['leftFront', 'rightFront', 'leftBack', 'rightBack']],
    [['FL', 'FR', 'BL', 'BR']],
    [['lf', 'rf', 'lb', 'rb']],
    [['left_front_drive', 'right_front_drive', 'left_rear_drive', 'right_rear_drive']],
    [['frontLeftMotor', 'frontRightMotor', 'rearLeftMotor', 'rearRightMotor']],
  ])('knows the wheels in %s', (names) => {
    const m = motors(...names);
    expect(names.map((n) => m[n])).toEqual([['frontLeft'], ['frontRight'], ['backLeft'], ['backRight']]);
  });

  it('gives a two motor drive both wheels of a side', () => {
    expect(motors('left_drive', 'right_drive')).toEqual({
      left_drive: ['frontLeft', 'backLeft'],
      right_drive: ['frontRight', 'backRight'],
    });
  });

  it('does not take a mechanism for a wheel, and leaves alone what it does not know', () => {
    expect(motors('left_lift', 'shooterRight', 'turret')).toEqual({
      left_lift: [],
      shooterRight: [],
      turret: [],
    });
  });

  it('finds a mechanism by another word for it', () => {
    const r = testMecanum();
    r.actuators.push({
      ...r.actuators[0]!,
      id: 'launcher',
      hwName: 'launcher',
    } as (typeof r.actuators)[number]);
    expect(matchHardware({ shooter: 'motor' }, r)).toEqual({ shooter: ['launcher'] });
  });
});
