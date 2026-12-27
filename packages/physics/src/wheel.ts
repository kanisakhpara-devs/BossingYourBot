// Wheel force model (see docs/PHYSICS_MODEL.md §Drivetrain). Rollers are not simulated: each wheel is a
// rule that turns motor torque and contact-point velocity into a ground force. All vectors are 2D, body frame.

export type V2 = [number, number];

export interface WheelGeometry {
  /** Unit vector the robot moves along when this wheel turns in its positive direction. */
  forward: V2;
  /** Angle from `forward` to the direction the wheel can push. Mecanum ±π/4, omni/traction 0. */
  rollerAngle: number;
  radius: number;
  /** Traction wheels have no free-rolling direction: sideways motion is resisted by grip. */
  traction: boolean;
}

export interface WheelInputs {
  /** Velocity of the contact point over the floor, body frame, m/s. */
  contactVel: V2;
  /** Normal force on this wheel, N. */
  normal: number;
  /** Friction coefficient along the pushing direction. */
  mu: number;
  /** Rolling resistance along the free direction, fraction of normal force. */
  rollerMu: number;
  /** For traction wheels: sideways grip as a damping coefficient (N per m/s), still capped at mu × normal. */
  lateralDamping: number;
}

export interface WheelState {
  /** Wheel speed implied by rolling without slip, rad/s. */
  omega: number;
  /** Ground force on the robot at this wheel, body frame, N. */
  force: V2;
  /** True when the pushing force hit the friction limit. */
  slipping: boolean;
}

const dot = (a: V2, b: V2) => a[0] * b[0] + a[1] * b[1];
const rot = (v: V2, a: number): V2 => [
  v[0] * Math.cos(a) - v[1] * Math.sin(a),
  v[0] * Math.sin(a) + v[1] * Math.cos(a),
];

/** Wheel speed from contact velocity (no slip): the roller lets the free component pass, the rest turns the wheel. */
export function wheelOmega(g: WheelGeometry, contactVel: V2): number {
  const n = rot(g.forward, g.rollerAngle);
  return dot(contactVel, n) / (g.radius * Math.cos(g.rollerAngle));
}

/**
 * Ground force for a given wheel torque. By power balance (τω = F·v with no slip) the pushing force along n is
 * τ / (r cos α). For mecanum this gives the familiar result: forward component τ/r, plus an equal sideways one.
 */
export function wheelForce(g: WheelGeometry, wheelTorque: number, inp: WheelInputs): WheelState {
  const n = rot(g.forward, g.rollerAngle);
  const free: V2 = [-n[1], n[0]];
  const c = Math.cos(g.rollerAngle);
  const omega = dot(inp.contactVel, n) / (g.radius * c);

  const limit = inp.mu * inp.normal;
  let fn = wheelTorque / (g.radius * c);
  const slipping = Math.abs(fn) > limit;
  if (slipping) fn = Math.sign(fn) * limit;

  const vFree = dot(inp.contactVel, free);
  // what the drive leaves of the tyre's grip: friction has one limit for both directions together
  const grip = Math.sqrt(Math.max(limit ** 2 - fn ** 2, 0));
  const fFree = g.traction
    ? Math.max(-grip, Math.min(grip, -inp.lateralDamping * vFree))
    : // tanh gives smooth rolling resistance that is ~constant when moving and fades to zero at rest
      -inp.rollerMu * inp.normal * Math.tanh(vFree / 0.02);

  return { omega, force: [fn * n[0] + fFree * free[0], fn * n[1] + fFree * free[1]], slipping };
}
