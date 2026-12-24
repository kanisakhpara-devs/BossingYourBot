// Compliant-roller contact model: intake rollers, star wheels and flywheels touching game pieces.
// See docs/PHYSICS_MODEL.md §Rollers. Everything here is in world coordinates, SI units.
import type { Roller } from '@bossingyourbot/protocol';

export type V3 = [number, number, number];

/**
 * Normal force (N) of a soft contact: spring k on the overlap plus damping at ratio 0.5. The damper is solved
 * implicitly over the step so it never removes more than the closing speed. An explicit spring-damper this stiff on a 50 g ball
 * overshoots at 240 Hz, and two at once (a ball pinched between a flywheel and its ramp) pump energy in.
 */
export function softNormal(k: number, depth: number, vn: number, m: number, dt: number) {
  const c = 2 * 0.5 * Math.sqrt(k * m);
  // spring and damper both backward Euler on the end-of-step overlap: stable at any stiffness (an explicit spring
  // went unstable above ~3000 N/m on a 50 g ball at 240 Hz, which capped the launcher's pinch), still exactly k·depth
  // for a ball held squashed, and the damper never removes more than the closing speed
  const g = k * dt + c;
  return Math.max(0, (k * depth - g * vn) / (1 + (g * dt) / m));
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** Where a roller is this step (world frame) and how fast its mount moves. */
export interface RollerPose {
  center: V3;
  /** unit axle direction */
  axis: V3;
  /** robot body linear velocity at its centre of mass, angular velocity, and that centre of mass */
  mountVel: V3;
  mountAngVel: V3;
  mountCom: V3;
}

export interface BallState {
  p: V3;
  v: V3;
  w: V3;
  r: number;
  m: number;
  /** 1/m + r²/I for a tangential push at the surface (solid sphere: 3.5/m, the game's hollow balls: 2.63/m) */
  invTangentMass: number;
}

export interface RollerContact {
  /** Impulse on the ball (world, N·s), applied at `point`. The mount gets the opposite. */
  impulse: V3;
  /** Paddle grip only: the tangential part, applied at the ball's centre (fins push the ball, not its skin). */
  push?: V3;
  point: V3;
  /** Angular impulse on the roller about its axle (N·m·s). */
  rollerAngularImpulse: number;
}

/**
 * One contact between a spinning compliant roller and a ball for one time step.
 * Normal: spring-damper on how far the ball pushes into the tread (Hunt–Crossley style, never pulls).
 * Tangential: the impulse that would make the tread and ball surface move together this step, capped by
 * Coulomb friction μ·N·dt. Solving it at the velocity level keeps it stable at 240 Hz even for light balls.
 */
export function rollerContact(
  def: Pick<Roller, 'radius' | 'halfLength' | 'stiffness' | 'friction' | 'inertia' | 'grip'>,
  pose: RollerPose,
  omega: number,
  ball: BallState,
  dt: number,
): RollerContact | undefined {
  const R = def.radius.value;
  const d = sub(ball.p, pose.center);
  const s = dot(d, pose.axis);
  if (Math.abs(s) > def.halfLength.value) return undefined;
  const radial = sub(d, scale(pose.axis, s));
  const dist = Math.hypot(...radial);
  const depth = R + ball.r - dist;
  if (depth <= 0 || dist < 1e-9) return undefined;
  const n = scale(radial, 1 / dist); // roller → ball
  const point = add(pose.center, add(scale(pose.axis, s), scale(n, R - depth)));

  const mountAt = (q: V3) => add(pose.mountVel, cross(pose.mountAngVel, sub(q, pose.mountCom)));
  const spinDir = cross(pose.axis, n); // tread velocity direction at the contact
  const tread = add(mountAt(point), scale(spinDir, omega * (R - depth)));
  const ballSurf = add(ball.v, cross(ball.w, sub(point, ball.p)));
  const rel = sub(ballSurf, tread); // ball surface relative to the tread
  const vn = dot(rel, n); // > 0: separating

  // critical-ish damping for the ball on the tread spring; never let the damper pull the ball in
  const k = def.stiffness.value;
  const N = softNormal(k, Math.min(depth, R * 0.5), vn, ball.m, dt);
  if (N === 0) return undefined;

  const slip = sub(rel, scale(n, vn)); // tangential slip of the ball over the tread
  const slipSpin = dot(slip, spinDir);
  const slipAxial = dot(slip, pose.axis);
  // A paddle (GripForce Gecko fins) hooks the ball and moves it bodily: the ball cannot spin its way out of it.
  const paddle = def.grip === 'paddle';
  const wBall = paddle ? 1 / ball.m : ball.invTangentMass;
  const wSpin = wBall + (R * R) / def.inertia.value;
  let jt = add(scale(spinDir, -slipSpin / wSpin), scale(pose.axis, -slipAxial / wBall));
  const jmax = def.friction.value * N * dt;
  const jlen = Math.hypot(...jt);
  if (jlen > jmax) jt = scale(jt, jmax / jlen);

  return {
    impulse: paddle ? scale(n, N * dt) : add(scale(n, N * dt), jt),
    ...(paddle ? { push: jt } : {}),
    point,
    // the ball pushed along spinDir means the tread was pushed back
    rollerAngularImpulse: -dot(jt, spinDir) * (R - depth),
  };
}

const norm = (a: V3): V3 => scale(a, 1 / Math.hypot(...a));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Contacts between a ball and a bladed roller (pinwheel / windmill indexer, see Roller.blades). Each blade is a
 * rigid flat plate; the soft ball squashes against it (spring-damper on the overlap, as in softShell.ts) and slides
 * on it with Coulomb friction. `ref` is the world direction of blade 0 at angle 0 (already off the axle).
 */
export function bladeContacts(
  def: Pick<Roller, 'halfLength' | 'stiffness' | 'friction'> & { blades: NonNullable<Roller['blades']> },
  pose: RollerPose,
  ref: V3,
  angle: number,
  omega: number,
  ball: BallState,
  dt: number,
): RollerContact[] {
  const { count, offset, from, to } = def.blades;
  const h = def.halfLength.value;
  const u = norm(sub(ref, scale(pose.axis, dot(ref, pose.axis))));
  const v = cross(pose.axis, u);
  const d = sub(ball.p, pose.center);
  const s = clamp(dot(d, pose.axis), -h, h);
  const out: RollerContact[] = [];
  for (let k = 0; k < count; k++) {
    const th = angle + (2 * Math.PI * k) / count;
    const dir = add(scale(u, Math.cos(th)), scale(v, Math.sin(th)));
    const side = cross(pose.axis, dir);
    const t = clamp(dot(d, dir), from, to);
    const q = add(pose.center, add(scale(pose.axis, s), add(scale(side, offset), scale(dir, t))));
    const gap = sub(ball.p, q);
    const dist = Math.hypot(...gap);
    if (dist >= ball.r || dist < 1e-9) continue;
    const n = scale(gap, 1 / dist); // blade → ball
    const depth = ball.r - dist;
    const mountAt = add(pose.mountVel, cross(pose.mountAngVel, sub(q, pose.mountCom)));
    const bladeVel = add(mountAt, cross(scale(pose.axis, omega), sub(q, pose.center)));
    const surf = sub(ball.p, scale(n, ball.r));
    const rel = sub(add(ball.v, cross(ball.w, sub(surf, ball.p))), bladeVel);
    const vn = dot(rel, n);
    const k_ = def.stiffness.value;
    const N = softNormal(k_, Math.min(depth, 0.04), vn, ball.m, dt);
    if (N === 0) continue;
    const slip = sub(rel, scale(n, vn));
    let jt = scale(slip, -1 / ball.invTangentMass);
    const jmax = def.friction.value * N * dt;
    const jl = Math.hypot(...jt);
    if (jl > jmax) jt = scale(jt, jmax / jl);
    const J = add(scale(n, N * dt), jt);
    // the ball pushes the blade back: angular impulse about the axle of −J applied at q
    out.push({
      impulse: J,
      point: q,
      rollerAngularImpulse: dot(cross(sub(q, pose.center), scale(J, -1)), pose.axis),
    });
  }
  return out;
}

/** What drives a roller: a DC motor or a continuous servo, reduced to torque = A·power − B·ω at the roller. */
export interface RollerDrive {
  /** stall torque at the actuator output, N·m (at the voltage the power is relative to) */
  stall: number;
  /** free speed at the actuator output, rad/s */
  free: number;
  /** roller speed ÷ actuator speed */
  ratio: number;
  /** power 0 coasts (FLOAT) instead of braking */
  float: boolean;
}

/**
 * Advances a roller's spin by one step with the actuator's back-EMF treated implicitly (stable for tiny inertias).
 * `power` already includes direction and battery scaling (−1..1 of nominal voltage).
 */
export function spinRoller(
  drive: RollerDrive,
  inertia: number,
  omega: number,
  power: number,
  contactAngularImpulse: number,
  dt: number,
) {
  const p = Math.max(-1, Math.min(1, power));
  const coast = p === 0 && drive.float;
  const A = coast ? 0 : (drive.stall * p) / drive.ratio;
  const B = coast ? 0 : drive.stall / (drive.ratio * drive.ratio * drive.free);
  return (inertia * omega + A * dt + contactAngularImpulse) / (inertia + B * dt);
}
