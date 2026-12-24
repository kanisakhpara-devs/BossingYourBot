// goBILDA's example TeleOp for the BioBuzz Starter Bot (BioBuzzStarterbotTeleopMecanum.java), mechanism half, ported
// line for line. Driving stays BossingYourBot's built-in mecanum mapping. Keys are the code's hardwareMap names.
import type { FtcGamepad } from '../input/gamepad';

export const LAUNCHER_TARGET_VELOCITY = 1250; // ticks/s, "2678 RPM" in goBILDA's comment
export const LAUNCHER_MIN_VELOCITY = 1200;
/** goBILDA feeds 50 ticks/s under the target; a team that raises the target keeps that margin. */
export const minVelocity = (target: number) => target - (LAUNCHER_TARGET_VELOCITY - LAUNCHER_MIN_VELOCITY);
/** launcher.setPIDFCoefficients(RUN_USING_ENCODER, new PIDFCoefficients(40, 0, 0, 12.5)) */
export const LAUNCHER_PIDF = { p: 40, i: 0, d: 0, f: 12.5 };

export interface MechanismOutput {
  /** setPower per hardware name */
  powers: Record<string, number>;
  /** launcher.setVelocity target, ticks/s */
  launcherVelocity: number;
}

/**
 * One loop() of the example code. `launcherVelocity` is launcher.getVelocity() right now; `targetVelocity` is the
 * code's LAUNCHER_TARGET_VELOCITY, which teams tune (the driver can change it in BossingYourBot with [ and ]).
 */
export function gobildaTeleop(
  g: FtcGamepad,
  launcherVelocity: number,
  targetVelocity = LAUNCHER_TARGET_VELOCITY,
): MechanismOutput {
  const intakePower = g.right_trigger - g.left_trigger;
  const target = g.right_bumper ? targetVelocity : 0;
  // goBILDA's code also does intakePower += 0.5 here, but after the intake setPower calls, and the next loop
  // recomputes intakePower from the triggers, so it never reaches a motor. Ported as it behaves.
  const windmill = g.right_bumper && launcherVelocity > minVelocity(targetVelocity) ? 1 : 0;
  return {
    powers: {
      intake: intakePower,
      left_intake_servo: intakePower,
      right_intake_servo: intakePower,
      windmillServo: windmill,
    },
    launcherVelocity: target,
  };
}
