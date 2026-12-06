// Rapier drive simulation. World frame: Z up, field centre at the origin, floor at z = 0.
// Body frame: x forward, y left, z up. See docs/PHYSICS_MODEL.md.
import RAPIER from '@dimforge/rapier3d-compat';
import type { Drivetrain, Robot, Vec3 } from '@simbot/protocol';
import { findMotor, type MotorModel } from '@simbot/parts-library';
import { motorOutput } from './motor.js';
import { wheelForce, type V2 } from './wheel.js';

export const PHYSICS_HZ = 240;
export const GRAVITY = 9.80665;
export const FIELD_SIZE = 3.6576; // 144 in, manual TU12 §9
/** Inner face of the perimeter rails, from the official BIOBUZZ field CAD (am-2556a rails at ±1.793 m). */
export const WALL_INNER = 1.793;
/** Top of the perimeter rails, from the same CAD (0.296 m). */
export const WALL_HEIGHT = 0.296;

/** A fixed triangle mesh in world coordinates (field structures from CAD, see build-field.ts). */
export interface StaticMesh {
  name: string;
  positions: number[];
  indices: number[];
}

/** A game piece (ball) where the field CAD places it: centre (world, m) and radius. */
export interface PieceDef {
  kind: 'pollen' | 'nectar';
  color: 'yellow' | 'red' | 'blue';
  p: Vec3;
  r: number;
}
/**
 * Ball properties. Sizes come from the field CAD (manual §9.8: 7.1 cm POLLEN, 9.1 cm NECTAR); everything else is
 * UNVERIFIED (the manual gives no mass): weigh one of each, and drop one on a tile to measure the bounce.
 */
export const PIECE = {
  mass: { pollen: 0.05, nectar: 0.09 },
  restitution: 0.4,
  friction: 0.5,
  /** shortcut: rolling resistance as angular damping (Rapier has none); tune with a roll-out test. */
  angularDamping: 0.6,
};

let ready: Promise<void> | undefined;
/** Loads Rapier's WASM once (safe to call many times). */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export interface MassSummary {
  mass: number;
  /** Body frame, relative to the robot origin (floor, centre). */
  com: Vec3;
  /** Principal moments about the CoM. shortcut: products of inertia are dropped; fine for a flat drive base. */
  inertia: Vec3;
}

export interface WheelTelemetry {
  id: string;
  /** rad/s, wheel shaft */
  omega: number;
  /** Accumulated wheel angle for rendering, rad. */
  angle: number;
  /** Ground force at the wheel, body frame, N. */
  force: V2;
  slipping: boolean;
  power: number;
  current: number;
}

export interface SimState {
  t: number;
  /** World position of the robot origin, m. */
  p: Vec3;
  heading: number;
  /** World velocity, m/s, and yaw rate, rad/s. */
  v: Vec3;
  omegaZ: number;
  wheels: WheelTelemetry[];
  /** Game piece centres, world, flat [x0, y0, z0, x1, …] in the order they were given. */
  pieces: number[];
}

interface WheelRt {
  w: Drivetrain['wheels'][number];
  motor: MotorModel;
  dir: number;
  ratio: number;
  efficiency: number;
  zeroPower: 'BRAKE' | 'FLOAT';
  angle: number;
  tel: WheelTelemetry;
}

export class DriveSim {
  readonly world: RAPIER.World;
  readonly body: RAPIER.RigidBody;
  readonly dt = 1 / PHYSICS_HZ;
  battery = 12;
  t = 0;
  private powers: Record<string, number> = {};
  private wheels: WheelRt[];
  private pieceBodies: { def: PieceDef; body: RAPIER.RigidBody }[] = [];

  constructor(
    readonly robot: Robot,
    readonly mass: MassSummary,
    start: { x: number; y: number; heading: number } = { x: 0, y: 0, heading: 0 },
    field: StaticMesh[] = [],
    pieces: PieceDef[] = [],
  ) {
    const dt = robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain');
    if (!dt) throw new Error(`Robot "${robot.name}" has no drivetrain`);
    this.drivetrain = dt;

    this.wheels = dt.wheels.map((w) => {
      const a = robot.actuators.find((x) => x.id === w.actuatorId);
      if (!a || a.kind !== 'motor') throw new Error(`Wheel ${w.id}: actuator ${w.actuatorId} is not a motor`);
      const motor = findMotor(a.model);
      if (!motor) throw new Error(`Wheel ${w.id}: unknown motor model ${a.model}`);
      const tr = robot.transmissions.find((t) => t.id === w.transmissionId);
      const ratio = tr ? tr.stages.reduce((r, s) => r * s.ratio, 1) : 1;
      const efficiency = tr ? tr.stages.reduce((e, s) => e * s.efficiency, 1) : 1;
      const tel: WheelTelemetry = {
        id: w.id,
        omega: 0,
        angle: 0,
        force: [0, 0],
        slipping: false,
        power: 0,
        current: 0,
      };
      return {
        w,
        motor,
        dir: a.direction === 'REVERSE' ? -1 : 1,
        ratio,
        efficiency,
        zeroPower: a.zeroPower,
        angle: 0,
        tel,
      };
    });

    this.world = new RAPIER.World({ x: 0, y: 0, z: -GRAVITY });
    this.world.timestep = this.dt;
    this.buildField(field);
    for (const def of pieces) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setAngularDamping(PIECE.angularDamping).setCcdEnabled(true),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.ball(def.r)
          .setMass(PIECE.mass[def.kind])
          .setFriction(PIECE.friction)
          .setRestitution(PIECE.restitution),
        body,
      );
      this.pieceBodies.push({ def, body });
    }
    this.resetPieces();

    const c = robot.collider;
    // The chassis box rests on the floor (frictionless); wheel forces are applied by our model, not by contacts.
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, 0)
      .setRotation(yawQuat(start.heading))
      // shortcut: pitch and roll locked (flat drive base); unlock when tipping/ramps matter.
      .enabledRotations(false, false, true)
      .setCanSleep(false);
    this.body = this.world.createRigidBody(desc);
    // Body origin is the robot origin (floor level under the robot centre); the box sits on the floor.
    const col = RAPIER.ColliderDesc.cuboid(c.halfExtents[0], c.halfExtents[1], c.halfExtents[2])
      .setTranslation(c.center[0], c.center[1], Math.max(c.center[2], c.halfExtents[2]))
      .setFriction(0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0)
      .setMassProperties(
        mass.mass,
        { x: mass.com[0], y: mass.com[1], z: mass.com[2] },
        { x: mass.inertia[0], y: mass.inertia[1], z: mass.inertia[2] },
        { x: 0, y: 0, z: 0, w: 1 },
      );
    this.world.createCollider(col, this.body);
  }

  private readonly drivetrain: Drivetrain;

  private buildField(meshes: StaticMesh[]) {
    const h = FIELD_SIZE / 2;
    // Balls need floor friction to roll. The robot box still slides: its Min combine rule makes its friction 0.
    const floor = RAPIER.ColliderDesc.cuboid(h + 1, h + 1, 0.05)
      .setTranslation(0, 0, -0.05)
      .setFriction(0.6);
    this.world.createCollider(floor);
    // Perimeter as four smooth boxes whose inner faces match the CAD rails (no snagging on panel seams).
    const t = 0.05;
    const w = WALL_INNER;
    for (const [x, y, hx, hy] of [
      [w + t, 0, t, w + 2 * t],
      [-w - t, 0, t, w + 2 * t],
      [0, w + t, w, t],
      [0, -w - t, w, t],
    ] as const) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, WALL_HEIGHT / 2)
          .setTranslation(x, y, WALL_HEIGHT / 2)
          .setFriction(0.3),
      );
    }
    for (const m of meshes) {
      const desc = RAPIER.ColliderDesc.trimesh(new Float32Array(m.positions), new Uint32Array(m.indices));
      if (desc) this.world.createCollider(desc.setFriction(0.3));
    }
  }

  /** Motor powers as team code would set them (DcMotor.setPower, direction applied here like the SDK). */
  setPowers(p: Record<string, number>) {
    this.powers = p;
  }

  step() {
    const b = this.body;
    const rot = b.rotation();
    const heading = quatYaw(rot);
    const lv = b.linvel();
    const wz = b.angvel().z;
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    // world → body
    const vb: V2 = [c * lv.x + s * lv.y, -s * lv.x + c * lv.y];
    const dtm = this.drivetrain;
    const normal = (this.mass.mass * GRAVITY) / this.wheels.length; // shortcut: equal load split, see PHYSICS_MODEL.md
    const com = this.mass.com;

    b.resetForces(true);
    b.resetTorques(true);
    const pos = b.translation();
    for (const r of this.wheels) {
      const [px, py] = [r.w.position[0] - com[0], r.w.position[1] - com[1]];
      const contactVel: V2 = [vb[0] - wz * py, vb[1] + wz * px];
      const g = {
        forward: [r.w.forward[0], r.w.forward[1]] as V2,
        rollerAngle: r.w.rollerAngle,
        radius: r.w.radius.value,
        traction: dtm.kind === 'traction',
      };
      const power = (this.powers[r.w.actuatorId] ?? 0) * r.dir;
      // First pass for wheel speed (needed by the motor), then force with the resulting torque.
      const probe = wheelForce(g, 0, { contactVel, normal, mu: 1, rollerMu: 0, lateralDamping: 0 });
      const out = motorOutput(r.motor, power, probe.omega * r.ratio, this.battery, r.zeroPower);
      const st = wheelForce(g, out.torque * r.ratio * r.efficiency, {
        contactVel,
        normal,
        mu: dtm.friction.value,
        rollerMu: dtm.rollerFriction.value,
        // shortcut: traction side grip as stiff damping (UNVERIFIED tuning); replace with a tyre slip model if needed
        lateralDamping: (this.mass.mass / this.wheels.length) * 200,
      });
      const fw = { x: c * st.force[0] - s * st.force[1], y: s * st.force[0] + c * st.force[1], z: 0 };
      const wx = r.w.position[0];
      const wy = r.w.position[1];
      b.addForceAtPoint(
        fw,
        { x: pos.x + c * wx - s * wy, y: pos.y + s * wx + c * wy, z: pos.z + com[2] },
        true,
      );
      r.angle += st.omega * this.dt;
      Object.assign(r.tel, {
        omega: st.omega,
        angle: r.angle,
        force: st.force,
        slipping: st.slipping,
        power,
        current: out.current,
      });
    }
    this.world.step();
    this.t += this.dt;
  }

  state(): SimState {
    const b = this.body;
    const p = b.translation();
    const v = b.linvel();
    return {
      t: this.t,
      p: [p.x, p.y, p.z],
      heading: quatYaw(b.rotation()),
      v: [v.x, v.y, v.z],
      omegaZ: b.angvel().z,
      wheels: this.wheels.map((r) => ({ ...r.tel, force: [...r.tel.force] as V2 })),
      pieces: this.pieceBodies.flatMap(({ body }) => {
        const q = body.translation();
        return [q.x, q.y, q.z];
      }),
    };
  }

  /** Teleport (reset button, start position picker). */
  reset(x: number, y: number, heading: number) {
    this.body.setTranslation({ x, y, z: 0 }, true);
    this.body.setRotation(yawQuat(heading), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Puts every game piece back where the field CAD has it, at rest. */
  resetPieces() {
    for (const { def, body } of this.pieceBodies) {
      // Some CAD balls sink ~1.5 cm into the foam tiles; start them resting on the floor instead.
      body.setTranslation({ x: def.p[0], y: def.p[1], z: Math.max(def.p[2], def.r) }, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  free() {
    this.world.free();
  }
}

export function yawQuat(yaw: number) {
  return { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) };
}

export function quatYaw(q: { x: number; y: number; z: number; w: number }) {
  return Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
}
