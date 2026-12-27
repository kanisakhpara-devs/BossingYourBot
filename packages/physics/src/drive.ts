// Built-in drive: no team code needed. Turns a drive command into motor powers for any drivetrain
// (mecanum, omni/X, traction, swerve) using the wheel geometry from the robot model.
import type { Actuator, Drivetrain } from '@bossingyourbot/protocol';
import { wheelOmega, type V2 } from './wheel.js';

export interface DriveCommand {
  /** -1..1 robot forward (+x) */
  forward: number;
  /** -1..1 robot left (+y) */
  left: number;
  /** -1..1 counter-clockwise seen from above */
  turn: number;
}

/** Rotates a field-frame command into the robot frame (field-centric driving). */
export function fieldToRobot(cmd: DriveCommand, heading: number): DriveCommand {
  const c = Math.cos(-heading);
  const s = Math.sin(-heading);
  return { forward: cmd.forward * c - cmd.left * s, left: cmd.forward * s + cmd.left * c, turn: cmd.turn };
}

/**
 * Inverse kinematics: the contact velocity each wheel would need for the commanded motion, converted to wheel
 * speed, normalised so the fastest wheel gets power 1. Returns actuator id → power, including the FORWARD/REVERSE
 * setting, so it is exactly what team code would send. For a swerve, a steering servo's entry is the angle its wheel
 * should point at, rad; there is none while the robot is told to stand still, so the wheels stay as they are.
 */
export function drivePowers(
  dt: Drivetrain,
  actuators: Actuator[],
  cmd: DriveCommand,
): Record<string, number> {
  const maxR = Math.max(...dt.wheels.map((w) => Math.hypot(w.position[0], w.position[1])), 1e-6);
  const out: Record<string, number> = {};
  const raw = dt.wheels.map((w) => {
    const [px, py] = [w.position[0], w.position[1]];
    const omegaZ = cmd.turn / maxR; // turn = 1 → outermost wheel moves at full speed
    const v: V2 = [cmd.forward - omegaZ * py, cmd.left + omegaZ * px];
    if (w.steering) {
      const speed = Math.hypot(...v);
      if (speed > 1e-4)
        out[w.steering.actuatorId] = Math.atan2(v[1], v[0]) - Math.atan2(w.forward[1], w.forward[0]);
      return speed;
    }
    const g = {
      forward: [w.forward[0], w.forward[1]] as V2,
      rollerAngle: w.rollerAngle,
      radius: 1,
      traction: false,
    };
    return wheelOmega(g, v);
  });
  const scale = Math.max(1, ...raw.map(Math.abs));
  dt.wheels.forEach((w, i) => {
    const a = actuators.find((x) => x.id === w.actuatorId);
    const dir = a?.kind === 'motor' && a.direction === 'REVERSE' ? -1 : 1;
    out[w.actuatorId] = (raw[i]! / scale) * dir;
  });
  return out;
}
