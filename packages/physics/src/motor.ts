// Brushed DC motor model (see docs/PHYSICS_MODEL.md §Motor).
import type { ZeroPowerBehavior } from '@bossingyourbot/protocol';
import type { MotorModel } from '@bossingyourbot/parts-library';

export interface MotorOutput {
  /** Torque at the gearmotor output shaft, N·m (positive = positive shaft direction). */
  torque: number;
  /** Current drawn, A (magnitude). */
  current: number;
}

/**
 * torque = stall × (V/Vnom − ω/ωfree). With power 0 and BRAKE the windings are shorted (V = 0), which gives the
 * strong back-EMF braking FTC teams feel; FLOAT opens the circuit so the motor coasts.
 * @param power  -1..1, already including the FORWARD/REVERSE direction setting
 * @param omega  output shaft speed, rad/s
 * @param battery battery voltage, V
 */
export function motorOutput(
  m: MotorModel,
  power: number,
  omega: number,
  battery: number,
  zeroPower: ZeroPowerBehavior,
): MotorOutput {
  const p = Math.max(-1, Math.min(1, power));
  if (p === 0 && zeroPower === 'FLOAT') return { torque: 0, current: 0 };
  const k = (p * battery) / m.nominalVoltage.value - omega / m.freeSpeed.value;
  return { torque: m.stallTorque.value * k, current: Math.abs(m.stallCurrent.value * k) };
}
