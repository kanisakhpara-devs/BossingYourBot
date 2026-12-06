// Rapier drive simulation. World frame: Z up, field centre at the origin, floor at z = 0.
// Body frame: x forward, y left, z up. See docs/PHYSICS_MODEL.md.
import RAPIER from '@dimforge/rapier3d-compat';
import type { Drivetrain, Robot, Roller, Vec3 } from '@simbot/protocol';
import { findMotor, findServo, type MotorModel } from '@simbot/parts-library';
import { motorOutput } from './motor.js';
import { wheelForce, type V2 } from './wheel.js';
import { bladeContacts, rollerContact, spinRoller, type RollerDrive, type V3 } from './rollers.js';
import { SoftShell, squashImpulse, type SquashParams } from './softShell.js';
import { HIVE, hiveAngle, hivePivot } from './hive.js';

/**
 * How game pieces squash against the robot's shell. UNVERIFIED: stiffness and friction are guesses, tuned so
 * goBILDA's intake takes POLLEN off the floor as their guide says it does, and stiff enough (10 N/mm) that the
 * launcher wheel can pinch a POLLEN against ramp G hard enough to throw faster as it spins faster. Squeeze a POLLEN on a scale to check.
 */
export const SQUASH: SquashParams = { stiffness: 10000, friction: 0.3 };

/**
 * Collision groups (Rapier: membership << 16 | filter). The chassis box only meets the field (it is the robot's
 * outline for driving); game pieces meet the robot's shell through soft contacts instead (with a shell), so they can go inside it.
 */
const GROUP = { field: 1, box: 2, piece: 8 };
const groups = (member: number, filter: number) => (member << 16) | filter;
const FIELD_GROUPS = groups(GROUP.field, GROUP.box | GROUP.piece);
const BOX_GROUPS = groups(GROUP.box, GROUP.field);
const PIECE_GROUPS = groups(GROUP.piece, GROUP.field | GROUP.box | GROUP.piece);

/** The robot's ball-handling geometry (hopper, ramps, hood) as one triangle mesh in the body frame. */
export interface RobotShell {
  positions: number[];
  indices: number[];
}

/**
 * REV hub velocity control (DcMotorEx.setVelocity, RUN_USING_ENCODER) as power = (P·error + F·target) / 32767,
 * velocities in encoder ticks/s. UNVERIFIED: REV does not publish the firmware's exact loop; this scaling matches
 * how FTC teams tune F (F ≈ 32767 / max ticks per second).
 */
export interface VelocityPidf {
  p: number;
  i: number;
  d: number;
  f: number;
}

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
  /** HIVE tilt from its CAD pose, rad about +x through its pivot, in field mesh order. */
  hives: number[];
  rollers: { id: string; omega: number; angle: number }[];
  /** Encoder velocity of every non-drive motor, ticks/s (what DcMotorEx.getVelocity returns). */
  motorVelocity: Record<string, number>;
}

interface RollerRt {
  def: Roller;
  drive: RollerDrive;
  dir: number;
  /** encoder ticks per actuator output radian (motors only) */
  ticksPerRad: number;
  omega: number;
  angle: number;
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
  private hives: { body: RAPIER.RigidBody; side: 1 | -1 }[] = [];
  private rollers: RollerRt[];
  private shell?: SoftShell;
  private velocityTargets: Record<string, { ticks: number; pidf: VelocityPidf }> = {};

  constructor(
    readonly robot: Robot,
    readonly mass: MassSummary,
    start: { x: number; y: number; heading: number } = { x: 0, y: 0, heading: 0 },
    field: StaticMesh[] = [],
    pieces: PieceDef[] = [],
    shell?: RobotShell,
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
          .setCollisionGroups(PIECE_GROUPS)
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
      // without a detailed shell the box is all the robot there is, so balls hit it
      .setCollisionGroups(shell?.indices.length ? BOX_GROUPS : groups(GROUP.box, GROUP.field | GROUP.piece))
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
    // Game pieces meet the shell through soft-squash contacts (softShell.ts), not a Rapier collider.
    if (shell?.indices.length) this.shell = new SoftShell(shell.positions, shell.indices);
    this.rollers = robot.rollers.map((def) => {
      if (!def.actuatorId)
        return {
          def,
          drive: { stall: 0, free: 1, ratio: 1, float: true },
          dir: 1,
          ticksPerRad: 0,
          omega: 0,
          angle: 0,
        };
      const a = robot.actuators.find((x) => x.id === def.actuatorId);
      if (!a) throw new Error(`Roller ${def.id}: no actuator ${def.actuatorId}`);
      if (a.kind === 'motor') {
        const m = findMotor(a.model);
        return {
          def,
          drive: {
            stall: m.stallTorque.value,
            free: m.freeSpeed.value,
            ratio: def.ratio.value,
            float: a.zeroPower === 'FLOAT',
          },
          dir: a.direction === 'REVERSE' ? -1 : 1,
          ticksPerRad: m.countsPerRev.value / (2 * Math.PI),
          omega: 0,
          angle: 0,
        };
      }
      const sv = findServo(a.model);
      return {
        def,
        // a continuous servo at power 0 holds still (it is commanded to stop), so it brakes
        drive: {
          stall: sv.stallTorque.value,
          free: sv.freeSpeed.value,
          ratio: def.ratio.value,
          float: false,
        },
        dir: a.direction === 'REVERSE' ? -1 : 1,
        ticksPerRad: 0,
        omega: 0,
        angle: 0,
      };
    });
  }

  private readonly drivetrain: Drivetrain;

  private buildField(meshes: StaticMesh[]) {
    const h = FIELD_SIZE / 2;
    // Balls need floor friction to roll. The robot box still slides: its Min combine rule makes its friction 0.
    const floor = RAPIER.ColliderDesc.cuboid(h + 1, h + 1, 0.05)
      .setCollisionGroups(FIELD_GROUPS)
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
          .setCollisionGroups(FIELD_GROUPS)
          .setFriction(0.3),
      );
    }
    for (const m of meshes) {
      if (/Hive/.test(m.name)) {
        this.buildHive(m);
        continue;
      }
      const desc = RAPIER.ColliderDesc.trimesh(new Float32Array(m.positions), new Uint32Array(m.indices));
      if (desc) this.world.createCollider(desc.setCollisionGroups(FIELD_GROUPS).setFriction(0.3));
    }
  }

  /** A HIVE as a body on a revolute joint (hive.ts); the joint limits are its two dampers. */
  private buildHive(m: StaticMesh) {
    const { pivot, side } = hivePivot(m.positions);
    const [px, py, pz] = pivot;
    const local = m.positions.map((v, i) => v - pivot[i % 3]!);
    const desc = RAPIER.ColliderDesc.trimesh(new Float32Array(local), new Uint32Array(m.indices));
    if (!desc) return;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(px, py, pz).setCanSleep(false),
    );
    // centre of mass above the pivot in the level frame, so in the CAD pose it leans toward the low side
    const { mass: M, comHeight: h } = HIVE;
    const lean = side * HIVE.rest;
    this.world.createCollider(
      desc
        .setCollisionGroups(FIELD_GROUPS)
        .setFriction(0.3)
        // shortcut: inertia of a 0.5 × 1.1 × 0.9 m box of the same mass; refine if the tip speed matters
        .setMassProperties(
          M,
          { x: 0, y: -Math.sin(lean) * h, z: Math.cos(lean) * h },
          { x: (M * (1.1 ** 2 + 0.9 ** 2)) / 12, y: (M * (0.5 ** 2 + 0.9 ** 2)) / 12, z: (M * (0.5 ** 2 + 1.1 ** 2)) / 12 },
          { x: 0, y: 0, z: 0, w: 1 },
        ),
      body,
    );
    const anchor = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const data = RAPIER.JointData.revolute({ x: px, y: py, z: pz }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    const joint = this.world.createImpulseJoint(data, anchor, body, true) as RAPIER.RevoluteImpulseJoint;
    // tipping lowers the up CELL: −2·rest about +x for blue (+y up), +2·rest for red. (JointData.limits is ignored.)
    joint.setLimits(side > 0 ? -2 * HIVE.rest : 0, side > 0 ? 0 : 2 * HIVE.rest);
    this.hives.push({ body, side });
  }

  /** Motor powers as team code would set them (DcMotor.setPower, direction applied here like the SDK). */
  setPowers(p: Record<string, number>) {
    this.powers = p;
  }

  /**
   * DcMotorEx.setVelocity (RUN_USING_ENCODER) for the given actuators, ticks/s; it wins over setPowers until
   * clearVelocity. Only roller motors have encoders modelled so far.
   */
  setVelocity(id: string, ticksPerSecond: number, pidf: VelocityPidf) {
    this.velocityTargets[id] = { ticks: ticksPerSecond, pidf };
  }

  clearVelocity(id: string) {
    delete this.velocityTargets[id];
  }

  /** DcMotorEx.getVelocity for a roller motor, ticks/s (0 for anything without an encoder). */
  getVelocity(actuatorId: string) {
    const r = this.rollers.find((x) => x.def.actuatorId === actuatorId && x.ticksPerRad);
    return r ? this.motorTicks(r) : 0;
  }

  private rollerPower(r: RollerRt) {
    const id = r.def.actuatorId;
    if (!id) return 0;
    const vt = this.velocityTargets[id];
    if (vt && r.ticksPerRad) {
      const ticks = this.motorTicks(r);
      // shortcut: P and F only (the example code sets I = D = 0); add I/D when a robot uses them.
      const raw = (vt.pidf.p * (vt.ticks - ticks) + vt.pidf.f * vt.ticks) / 32767;
      return Math.max(-1, Math.min(1, raw)) * r.dir * (this.battery / 12);
    }
    return (this.powers[id] ?? 0) * r.dir * (this.battery / 12);
  }

  /** Signed encoder velocity as team code sees it (direction setting applied). */
  private motorTicks(r: RollerRt) {
    return (r.omega / r.def.ratio.value) * r.ticksPerRad * r.dir;
  }

  /** Game piece ↔ robot shell squash contacts for one step (before the Rapier step). */
  private stepShell() {
    const shell = this.shell;
    if (!shell) return;
    const b = this.body;
    const q = b.rotation();
    const qi = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
    const t = b.translation();
    const lv = b.linvel();
    const av = b.angvel();
    const com = b.worldCom();
    const cross = (a: V3, c: V3): V3 => [
      a[1] * c[2] - a[2] * c[1],
      a[2] * c[0] - a[0] * c[2],
      a[0] * c[1] - a[1] * c[0],
    ];
    for (const { def, body } of this.pieceBodies) {
      const p = body.translation();
      const hits = shell.contacts(rotate(qi, [p.x - t.x, p.y - t.y, p.z - t.z]), def.r);
      if (!hits.length) continue;
      const m = PIECE.mass[def.kind];
      for (const h of hits) {
        // fresh velocity per contact (impulses apply at once): with a stale one, every contact cancels the whole
        // closing speed and several together throw the ball back many times faster (the 100 m/s flings)
        const v = body.linvel();
        const w = body.angvel();
        const n = rotate(q, h.normal);
        const pc = rotate(q, h.point);
        const at: V3 = [pc[0] + t.x, pc[1] + t.y, pc[2] + t.z];
        const rv = cross([av.x, av.y, av.z], [at[0] - com.x, at[1] - com.y, at[2] - com.z]);
        const bv = cross([w.x, w.y, w.z], [at[0] - p.x, at[1] - p.y, at[2] - p.z]);
        const rel: V3 = [v.x + bv[0] - lv.x - rv[0], v.y + bv[1] - lv.y - rv[1], v.z + bv[2] - lv.z - rv[2]];
        const imp = squashImpulse(n, h.depth, rel, m, 3.5 / m, SQUASH, this.dt);
        if (!imp) continue;
        const point = { x: at[0], y: at[1], z: at[2] };
        body.applyImpulseAtPoint({ x: imp[0], y: imp[1], z: imp[2] }, point, true);
        b.applyImpulseAtPoint({ x: -imp[0], y: -imp[1], z: -imp[2] }, point, true);
      }
    }
  }

  /** Roller ↔ game piece contacts and roller spin for one step (before the Rapier step). */
  private stepRollers() {
    const b = this.body;
    const q = b.rotation();
    const t = b.translation();
    const lv = b.linvel();
    const av = b.angvel();
    const com = b.worldCom();
    const rot = (v: Vec3): V3 => rotate(q, v);
    for (const r of this.rollers) {
      const c = rot(r.def.center);
      const pose = {
        center: [c[0] + t.x, c[1] + t.y, c[2] + t.z] as V3,
        axis: rot(r.def.axis),
        mountVel: [lv.x, lv.y, lv.z] as V3,
        mountAngVel: [av.x, av.y, av.z] as V3,
        mountCom: [com.x, com.y, com.z] as V3,
      };
      const reach = r.def.radius.value + r.def.halfLength.value + 0.06;
      let angular = 0;
      for (const { def, body } of this.pieceBodies) {
        const p = body.translation();
        if (Math.abs(p.x - pose.center[0]) > reach || Math.abs(p.y - pose.center[1]) > reach) continue;
        if (Math.abs(p.z - pose.center[2]) > reach) continue;
        const v = body.linvel();
        const w = body.angvel();
        const m = PIECE.mass[def.kind];
        const ball = {
          p: [p.x, p.y, p.z] as V3,
          v: [v.x, v.y, v.z] as V3,
          w: [w.x, w.y, w.z] as V3,
          r: def.r,
          m,
          invTangentMass: 3.5 / m,
        };
        const blades = r.def.blades;
        const hits = blades
          ? bladeContacts({ ...r.def, blades }, pose, rot([1, 0, 0]), r.angle, r.omega, ball, this.dt)
          : [rollerContact(r.def, pose, r.omega, ball, this.dt)];
        for (const hit of hits) {
          if (!hit) continue;
          const [ix, iy, iz] = hit.impulse;
          const at = { x: hit.point[0], y: hit.point[1], z: hit.point[2] };
          body.applyImpulseAtPoint({ x: ix, y: iy, z: iz }, at, true);
          b.applyImpulseAtPoint({ x: -ix, y: -iy, z: -iz }, at, true);
          if (hit.push) {
            const [px, py, pz] = hit.push;
            body.applyImpulse({ x: px, y: py, z: pz }, true);
            b.applyImpulseAtPoint({ x: -px, y: -py, z: -pz }, at, true);
          }
          angular += hit.rollerAngularImpulse;
        }
      }
      r.omega = spinRoller(r.drive, r.def.inertia.value, r.omega, this.rollerPower(r), angular, this.dt);
      r.angle += r.omega * this.dt;
    }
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
    this.stepShell();
    this.stepRollers();
    for (const h of this.hives) {
      h.body.resetTorques(true);
      h.body.addTorque({ x: -HIVE.damping * h.body.angvel().x, y: 0, z: 0 }, true);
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
      hives: this.hives.map((h) => hiveAngle(h.body.rotation())),
      rollers: this.rollers.map((r) => ({ id: r.def.id, omega: r.omega, angle: r.angle })),
      motorVelocity: Object.fromEntries(
        this.rollers.filter((r) => r.ticksPerRad).map((r) => [r.def.actuatorId!, this.motorTicks(r)]),
      ),
    };
  }

  /** Teleport (reset button, start position picker). */
  reset(x: number, y: number, heading: number) {
    this.body.setTranslation({ x, y, z: 0 }, true);
    this.body.setRotation(yawQuat(heading), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Teleports one game piece (by its index in `pieces`) to rest at p. */
  placePiece(i: number, p: V3) {
    const b = this.pieceBodies[i]!.body;
    b.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Puts every game piece back where the field CAD has it, at rest, and both HIVEs back on their CAD-pose damper. */
  resetPieces() {
    for (const { body } of this.hives) {
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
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

/** Rotates v by the unit quaternion q. */
export function rotate(q: { x: number; y: number; z: number; w: number }, v: Vec3): V3 {
  const [x, y, z] = v;
  const tx = 2 * (q.y * z - q.z * y);
  const ty = 2 * (q.z * x - q.x * z);
  const tz = 2 * (q.x * y - q.y * x);
  return [
    x + q.w * tx + (q.y * tz - q.z * ty),
    y + q.w * ty + (q.z * tx - q.x * tz),
    z + q.w * tz + (q.x * ty - q.y * tx),
  ];
}

export function yawQuat(yaw: number) {
  return { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) };
}

export function quatYaw(q: { x: number; y: number; z: number; w: number }) {
  return Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
}
