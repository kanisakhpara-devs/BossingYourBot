// The mechanisms of a robot a team sent in: everything comes from robot.json, nothing is specific to one robot.
// Joints (lifts, arms, claw fingers) follow their motor's speed under gravity's load; balls meet them softly (sim.ts).
// shortcut: a joint has no inertia and does not push the chassis, and arms pass through the field; give the links
// bodies of their own when tipping or hanging matters.
import { findMotor, findServo } from '@bossingyourbot/parts-library';
import type { Control, Grab, Joint, Vec3 } from '@bossingyourbot/protocol';
import type { V3 } from './rollers.js';
import { GRAVITY, rotate, type DriveSim, type TeamPowers } from './sim.js';

export interface LabelledState {
  /** Balls in its claws, and how many of them are NECTAR. */
  held: number;
  nectar: number;
  /** Controls that are switched on: toggles that run, claws that are shut. */
  on: string[];
}

type Goto = Extract<Control['action'], { type: 'grab' | 'goto' }>;
interface Driven {
  joint: Joint & { drive: NonNullable<Joint['drive']> };
  /** Joint speed at full power without load, rad/s or m/s, and how much of it each N or N·m of load takes off. */
  free: number;
  give: number;
  /** +1 if positive power (after the code's setDirection) makes the joint grow. */
  sign: 1 | -1;
}

/** Rotation by `angle` about the unit vector `axis`. */
const turn = (axis: Vec3, angle: number) => {
  const s = Math.sin(angle / 2);
  return { x: axis[0] * s, y: axis[1] * s, z: axis[2] * s, w: Math.cos(angle / 2) };
};
const add = (a: Vec3, b: Vec3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];

export class Labelled {
  readonly joints: Record<string, number> = {};
  private before: Record<string, number> = {};
  private readonly chains = new Map<string, Joint[]>();
  private readonly driven: Driven[];
  private goals: Record<string, number> = {};
  private readonly held = new Map<string, number>();
  private on = new Set<string>();
  private pressed: ReadonlySet<string> = new Set();

  constructor(
    private readonly sim: DriveSim,
    private readonly dt: number,
  ) {
    const { robot } = sim;
    for (const joint of robot.joints) {
      const chain: Joint[] = [];
      for (let j: Joint | undefined = joint; j; j = robot.joints.find((x) => x.child === j!.parent)) {
        if (chain.includes(j)) throw new Error(`Joint ${joint.id} is its own parent`);
        chain.push(j);
      }
      this.chains.set(joint.id, chain);
    }
    this.driven = robot.joints.flatMap((joint) => {
      const { drive } = joint;
      if (!drive) return [];
      const a = robot.actuators.find((x) => x.id === drive.actuatorId);
      if (!a) throw new Error(`Joint ${joint.id}: no actuator ${drive.actuatorId}`);
      const m = a.kind === 'motor' ? findMotor(a.model) : findServo(a.model);
      return [
        {
          joint: { ...joint, drive },
          free: m.freeSpeed.value * Math.abs(drive.perRad),
          give: (m.freeSpeed.value * drive.perRad ** 2) / m.stallTorque.value,
          sign: Math.sign(drive.perRad) * (a.direction === 'REVERSE' ? -1 : 1) > 0 ? 1 : -1,
        } as Driven,
      ];
    });
    for (const d of this.driven) this.joints[d.joint.id] = 0;
    this.before = { ...this.joints };
  }

  /** Where a point (body frame, joints at 0) on the joint's moving side is now, body frame. */
  point(jointId: string | undefined, p: Vec3, at = this.joints): V3 {
    let out: V3 = [...p];
    for (const j of this.chain(jointId)) {
      const q = at[j.id] ?? 0;
      out =
        j.kind === 'prismatic'
          ? add(out, j.axis, q)
          : add(rotate(turn(j.axis, q), add(out, j.origin, -1)), j.origin);
    }
    return out;
  }

  /** point() backwards. */
  home(jointId: string | undefined, p: Vec3): V3 {
    let out: V3 = [...p];
    for (const j of [...this.chain(jointId)].reverse()) {
      const q = this.joints[j.id] ?? 0;
      out =
        j.kind === 'prismatic'
          ? add(out, j.axis, -q)
          : add(rotate(turn(j.axis, -q), add(out, j.origin, -1)), j.origin);
    }
    return out;
  }

  direction(jointId: string | undefined, v: Vec3): V3 {
    return add(this.point(jointId, v), this.point(jointId, [0, 0, 0]), -1);
  }

  /** Velocity (body frame, relative to the chassis) of the joint's moving side at body point p. */
  velocity(jointId: string | undefined, p: Vec3): V3 {
    if (!jointId) return [0, 0, 0];
    const was = this.point(jointId, this.home(jointId, p), this.before);
    return add(p, was, -1).map((v) => v / this.dt) as V3;
  }

  private chain(jointId: string | undefined) {
    return jointId ? (this.chains.get(jointId) ?? []) : [];
  }

  /** One physics step. `pressed`: ids of the controls held down, or undefined while the robot is disabled. */
  step(pressed: ReadonlySet<string> | undefined): Record<string, number> {
    this.before = { ...this.joints };
    const powers: Record<string, number> = {};
    if (!pressed) {
      this.goals = {};
      for (const c of this.sim.robot.controls) if (c.action.type === 'power') this.on.delete(c.id);
    }
    for (const c of pressed ? this.sim.robot.controls : []) {
      const down = pressed!.has(c.id);
      const hit = down && !this.pressed.has(c.id);
      const { action } = c;
      if (action.type === 'power') {
        if (hit && action.toggle) this.flip(c.id);
        if (!(action.toggle ? this.on.has(c.id) : down)) continue;
        for (const [id, p] of Object.entries(action.powers))
          powers[id] = Math.min(Math.max((powers[id] ?? 0) + p, -1), 1);
      } else if (hit) {
        if (action.type === 'grab') this.toggleGrab(c.id, action);
        else Object.assign(this.goals, action.joints);
      }
    }
    this.pressed = pressed ?? new Set();
    if (pressed) for (const d of this.driven) this.moveJoint(d, powers);
    this.carry();
    return powers;
  }

  /** One physics step while a team's code runs the motors instead of the controls. */
  stepTeam({ powers, goals }: TeamPowers) {
    this.before = { ...this.joints };
    // the code sets a servo once and expects it to stay there
    Object.assign(this.goals, goals);
    for (const d of this.driven) this.moveJoint(d, powers);
    // a claw takes hold when the code shuts it, as nothing in the code says "grab"
    for (const c of this.sim.robot.controls) {
      if (c.action.type !== 'grab') continue;
      const { grabId, fingers } = c.action;
      const ends = Object.entries(fingers);
      const grab = this.sim.robot.grabs.find((g) => g.id === grabId);
      if (!grab || !ends.length) continue;
      const shut = ends.every(([id, [open, closed]]) => (this.joints[id]! - open) / (closed - open) > 0.6);
      if (shut === this.on.has(c.id)) continue;
      this.flip(c.id);
      if (shut) this.take(grab);
      else this.letGo(grab);
    }
    this.carry();
  }

  /** Force (N) or torque (N·m) of gravity against the joint's positive direction, the way the robot stands now. */
  private load(j: Driven['joint']) {
    const { carries } = j.drive;
    if (!carries) return 0;
    const axis = this.direction(j.id, j.axis);
    const [o, c] = [this.point(j.id, j.origin), this.point(j.id, carries.com)];
    // how much the weight rises for each radian or metre
    const rise = j.kind === 'prismatic' ? axis[2] : axis[0] * (c[1] - o[1]) - axis[1] * (c[0] - o[0]);
    return carries.mass * GRAVITY * rise;
  }

  private flip(id: string) {
    if (!this.on.delete(id)) this.on.add(id);
  }

  private moveJoint(d: Driven, powers: Record<string, number>) {
    const { id, limits, drive } = d.joint;
    const [lo, hi] = limits?.value ?? [-Infinity, Infinity];
    const q = this.joints[id]!;
    const share = this.sim.battery / 12;
    const power = powers[drive.actuatorId] ?? 0;
    const sag = d.give * this.load(d.joint);
    let next = q;
    if (power) {
      delete this.goals[id]; // the driver took over
      next = q + (power * d.sign * d.free * share - sag) * this.dt;
    } else if (this.goals[id] !== undefined) {
      const goal = this.goals[id]!;
      const speed = Math.sign(goal - q) * d.free * share - sag;
      const step = speed * this.dt;
      // a motor too weak for the load sinks instead of getting there
      next =
        Math.sign(step) === Math.sign(goal - q) && Math.abs(step) >= Math.abs(goal - q) ? goal : q + step;
      if (q === goal) next = q;
    }
    this.joints[id] = Math.min(Math.max(next, lo), hi);
  }

  private toggleGrab(controlId: string, action: Extract<Goto, { type: 'grab' }>) {
    const grab = this.sim.robot.grabs.find((g) => g.id === action.grabId);
    if (!grab) return;
    const shut = !this.on.has(controlId);
    this.flip(controlId);
    for (const [id, [open, closed]] of Object.entries(action.fingers)) this.goals[id] = shut ? closed : open;
    if (shut) this.take(grab);
    else this.letGo(grab);
  }

  /** Takes the nearest ball in reach, if there is one. */
  private take(grab: Grab) {
    const { sim } = this;
    const at = this.point(grab.jointId, grab.center);
    const near = sim.pieces
      .map((p, i) => ({ p, i, far: Math.hypot(...add(sim.toBody(sim.piecePosition(i)), at, -1)) }))
      .filter(({ p, i, far }) => far < grab.radius && grab.takes.includes(p.kind) && sim.isLoose(i))
      // G408: leave the other alliance's NECTAR alone (the app always plays red)
      .filter(({ p }) => p.color !== 'blue')
      .sort((a, b) => a.far - b.far)[0];
    if (!near) return;
    sim.hold(near.i);
    this.held.set(grab.id, near.i);
  }

  private letGo(grab: Grab) {
    const i = this.held.get(grab.id);
    if (i === undefined) return;
    this.held.delete(grab.id);
    const p = this.point(grab.jointId, grab.center);
    const { linear, spin, turn: q } = this.sim.motion();
    const [v, arm] = [rotate(q, this.velocity(grab.jointId, p)), rotate(q, p)];
    this.sim.release(
      i,
      this.sim.toWorld(p),
      [linear[0] + v[0] - spin * arm[1], linear[1] + v[1] + spin * arm[0], v[2]],
      !this.sim.hasShell,
    );
  }

  private carry() {
    for (const [grabId, i] of this.held) {
      const g = this.sim.robot.grabs.find((x) => x.id === grabId)!;
      this.sim.carry(i, this.sim.toWorld(this.point(g.jointId, g.center)));
    }
  }

  /** Everything home. A pre-loaded ball that sits in a claw starts held by it. */
  reset() {
    this.held.clear();
    this.on.clear();
    this.goals = {};
    this.pressed = new Set();
    for (const id of Object.keys(this.joints)) this.joints[id] = 0;
    this.before = { ...this.joints };
    for (const c of this.sim.robot.controls) {
      if (c.action.type !== 'grab') continue;
      const { grabId } = c.action;
      const grab = this.sim.robot.grabs.find((g) => g.id === grabId);
      if (!grab || this.held.has(grabId)) continue;
      const near = this.sim.pieces.some(
        (p) => p.onRobot && Math.hypot(...add(p.p, grab.center, -1)) < grab.radius,
      );
      if (near) this.toggleGrab(c.id, c.action);
    }
  }

  state(): LabelledState {
    const balls = [...this.held.values()].map((i) => this.sim.pieces[i]!);
    return {
      held: balls.length,
      nectar: balls.filter((b) => b.kind === 'nectar').length,
      on: [...this.on],
    };
  }
}
