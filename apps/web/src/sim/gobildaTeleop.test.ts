import { describe, expect, it } from 'vitest';
import { fromKeyboard, NEUTRAL } from '../input/gamepad';
import { gobildaTeleop, LAUNCHER_TARGET_VELOCITY } from './gobildaTeleop';

describe("goBILDA's Starter Bot TeleOp (mechanisms)", () => {
  it('runs the intake and both corner servos at right trigger minus left trigger', () => {
    const out = gobildaTeleop({ ...NEUTRAL, right_trigger: 0.8, left_trigger: 0.3 }, 0);
    expect(out.powers.intake).toBeCloseTo(0.5);
    expect(out.powers.left_intake_servo).toBeCloseTo(0.5);
    expect(out.powers.right_intake_servo).toBeCloseTo(0.5);
    expect(out.launcherVelocity).toBe(0);
  });

  it('spins the launcher up on right bumper and feeds only once it passes 1200 ticks/s', () => {
    const slow = gobildaTeleop({ ...NEUTRAL, right_bumper: true }, 900);
    expect(slow.launcherVelocity).toBe(LAUNCHER_TARGET_VELOCITY);
    expect(slow.powers.windmillServo).toBe(0);
    const fast = gobildaTeleop({ ...NEUTRAL, right_bumper: true }, 1240);
    expect(fast.powers.windmillServo).toBe(1);
    // as in goBILDA's code, the intakePower += 0.5 never reaches the motors
    expect(fast.powers.intake).toBe(0);
  });

  it('a tuned target keeps the 50 ticks/s feed margin', () => {
    expect(gobildaTeleop({ ...NEUTRAL, right_bumper: true }, 1700, 1750).launcherVelocity).toBe(1750);
    expect(gobildaTeleop({ ...NEUTRAL, right_bumper: true }, 1690, 1750).powers.windmillServo).toBe(0);
    expect(gobildaTeleop({ ...NEUTRAL, right_bumper: true }, 1710, 1750).powers.windmillServo).toBe(1);
  });

  it('maps J, K and Space to intake, outtake and launch', () => {
    const g = fromKeyboard(new Set(['KeyJ', 'Space']));
    expect(g.right_trigger).toBe(1);
    expect(g.left_trigger).toBe(0);
    expect(g.right_bumper).toBe(true);
    expect(fromKeyboard(new Set(['KeyK'])).left_trigger).toBe(1);
  });
});
