// The internal robot model (robot.json). Every import path produces this, everything else reads it.
// SI units everywhere: metres, kilograms, seconds, radians, newtons.
// Frames: robot body frame and world frame are both Z-up, X forward, Y left (FTC / ROS convention).
// The renderer converts to Three.js Y-up in one place.
import { z } from 'zod';

export const ROBOT_SCHEMA_VERSION = 1;

export const Origin = z.enum(['cad', 'estimated', 'library', 'edited']);
export type Origin = z.infer<typeof Origin>;

/** A value plus where it came from, so the UI can show a "from CAD / estimated / library / edited" badge. */
export function sourced<T extends z.ZodType>(value: T) {
  return z.object({ value, origin: Origin, note: z.string().optional() });
}
export type Sourced<T> = { value: T; origin: Origin; note?: string };

const finite = z.number().finite();
export const Vec3 = z.tuple([finite, finite, finite]);
export type Vec3 = z.infer<typeof Vec3>;
export const Quat = z.tuple([finite, finite, finite, finite]); // x, y, z, w
export const Pose = z.object({ p: Vec3, q: Quat });
export type Pose = z.infer<typeof Pose>;
/** Inertia about the part's own centre of mass: Ixx, Iyy, Izz, Ixy, Ixz, Iyz (kg·m²). */
export const Inertia = z.tuple([finite, finite, finite, finite, finite, finite]);
export type Inertia = z.infer<typeof Inertia>;

export const Part = z.object({
  id: z.string(),
  name: z.string(),
  cadName: z.string(),
  vendor: z.object({ vendor: z.string(), sku: z.string(), libraryId: z.string().optional() }).optional(),
  mesh: z.string().optional(),
  mass: sourced(finite.nonnegative()),
  /** Centre of mass in the robot body frame (CAD meshes are already in assembly space). */
  com: sourced(Vec3),
  inertia: sourced(Inertia),
  material: z.string(),
  groupId: z.string(),
  pose: Pose,
});
export type Part = z.infer<typeof Part>;

export const RigidGroup = z.object({ id: z.string(), name: z.string(), partIds: z.array(z.string()) });
export type RigidGroup = z.infer<typeof RigidGroup>;

export const Joint = z.object({
  id: z.string(),
  kind: z.enum(['revolute', 'prismatic', 'fixed']),
  parent: z.string(),
  child: z.string(),
  origin: Vec3,
  axis: Vec3,
  limits: sourced(z.tuple([finite, finite])).optional(),
  source: z.enum(['onshape-mate', 'manual', 'detection']),
  /** What moves it in a robot the team labelled. The concept bots move their joints in code instead. */
  drive: z
    .object({
      actuatorId: z.string(),
      /** Joint travel (rad or m) for each radian the actuator's output turns. Negative: it goes the other way. */
      perRad: finite.refine((v) => v !== 0, 'must not be 0'),
      /** What this actuator holds up against gravity: kg, and the middle of it (body frame, joints at 0). */
      carries: z.object({ mass: finite.nonnegative(), com: Vec3 }).optional(),
    })
    .optional(),
});
export type Joint = z.infer<typeof Joint>;

export const Transmission = z.object({
  id: z.string(),
  /** Actuator id (or a previous transmission id when stages chain). */
  from: z.string(),
  stages: z.array(
    z.object({
      kind: z.enum(['gear', 'belt', 'chain', 'direct']),
      /** Output turns slower by this factor: ratio 2 means 2 input turns per output turn. */
      ratio: finite.positive(),
      efficiency: finite.min(0).max(1),
    }),
  ),
});
export type Transmission = z.infer<typeof Transmission>;

export const ZeroPowerBehavior = z.enum(['BRAKE', 'FLOAT']);
export type ZeroPowerBehavior = z.infer<typeof ZeroPowerBehavior>;

export const Actuator = z.discriminatedUnion('kind', [
  z.object({
    id: z.string(),
    kind: z.literal('motor'),
    /** parts-library id, e.g. "gobilda-5203-2402-0019" */
    model: z.string(),
    hwName: z.string(),
    direction: z.enum(['FORWARD', 'REVERSE']),
    zeroPower: ZeroPowerBehavior.default('BRAKE'),
    port: z.string().optional(),
  }),
  z.object({
    id: z.string(),
    kind: z.literal('servo'),
    model: z.string(),
    hwName: z.string(),
    mode: z.enum(['standard', 'continuous']),
    rangeRad: finite.positive(),
    pwm: z.tuple([finite, finite]),
    /** CRServo.setDirection / Servo.setDirection, applied by the sim like the SDK does. */
    direction: z.enum(['FORWARD', 'REVERSE']).default('FORWARD'),
  }),
]);

/**
 * A spinning compliant wheel or roller that handles game pieces (intake rollers, star wheels, flywheels).
 * Balls touch it through BossingYourBot's compliant-contact model (docs/PHYSICS_MODEL.md §Rollers), not a rigid collider:
 * the wheel squashes by up to `compression`, which is what gives it grip.
 */
export const Roller = z.object({
  id: z.string(),
  name: z.string(),
  /** Drives the roller; absent for a free-spinning (passive) roller. */
  actuatorId: z.string().optional(),
  /** The joint it rides on (an intake on an arm); absent on the chassis. Centre and axis are given with joints at 0. */
  jointId: z.string().optional(),
  /** Axle centre, body frame. */
  center: Vec3,
  /** Unit axle direction, body frame; positive actuator output spins the roller counter-clockwise about it. */
  axis: Vec3,
  radius: sourced(finite.positive()),
  /** Half the roller's length along its axle (contact region). */
  halfLength: sourced(finite.positive()),
  /** Roller speed ÷ actuator output speed (gearing up > 1). */
  ratio: sourced(finite.positive()),
  /** Spinning inertia about the axle at the roller, including the reflected actuator rotor, kg·m². */
  inertia: sourced(finite.positive()),
  /** Radial stiffness of the compliant tread, N/m. */
  stiffness: sourced(finite.positive()),
  /** Tread-to-game-piece friction coefficient. */
  friction: sourced(finite.nonnegative()),
  /**
   * surface: a smooth tread grips the ball's skin (the ball may just spin). paddle: fins or flaps hook the ball and
   * move it bodily (GripForce Gecko wheels, star wheels).
   */
  grip: z.enum(['surface', 'paddle']).default('surface'),
  /**
   * Flat blades instead of a round tread (a pinwheel or windmill indexer). Each blade is a plate through the axle
   * plane: it runs along direction d from `from` to `to` metres, sits `offset` metres off the axle along axis × d,
   * and spans ±halfLength along the axle. Blade 0 points along the body's +x (projected off the axle) at angle 0;
   * the rest follow every 2π/count. `radius` is then the blade tip's reach (used only to skip far balls).
   */
  blades: z
    .object({ count: z.number().int().positive(), offset: finite, from: finite, to: finite })
    .optional(),
});
export type Roller = z.infer<typeof Roller>;
export type Actuator = z.infer<typeof Actuator>;

export const DriveWheel = z.object({
  id: z.string(),
  /** Parts that spin with this wheel (for rendering); they must not be in the chassis's static mesh. */
  partIds: z.array(z.string()),
  /** Contact point under the axle centre, body frame (z = 0 at the floor). */
  position: Vec3,
  /** Unit vector the robot moves along when this wheel spins "forward", body frame. */
  forward: Vec3,
  radius: sourced(finite.positive()),
  /**
   * Angle from `forward` to the direction this wheel can push (perpendicular to its free-rolling direction), in
   * the ground plane, radians. Mecanum ±π/4; omni and traction 0.
   */
  rollerAngle: finite,
  actuatorId: z.string(),
  transmissionId: z.string().optional(),
  /** Swerve: the joint that turns this wheel to where it points (0 = `forward`), and its servo. */
  steering: z.object({ jointId: z.string(), actuatorId: z.string() }).optional(),
});
export type DriveWheel = z.infer<typeof DriveWheel>;

const mechanismBase = {
  id: z.string(),
  name: z.string(),
  partIds: z.array(z.string()),
  source: z.enum(['auto', 'manual']),
  detection: z.object({ confidence: finite.min(0).max(1), reason: z.string(), rule: z.string() }).optional(),
};

export const Mechanism = z.discriminatedUnion('type', [
  z.object({
    ...mechanismBase,
    type: z.literal('drivetrain'),
    kind: z.enum(['mecanum', 'omni', 'traction', 'xdrive', 'swerve']),
    wheels: z.array(DriveWheel).min(2),
    /** Tile-to-roller friction coefficient along the wheel's pushing direction. */
    friction: sourced(finite.positive()),
    /** Rolling resistance along the free (roller) direction, as a fraction of normal force. */
    rollerFriction: sourced(finite.nonnegative()),
  }),
  z.object({
    ...mechanismBase,
    type: z.enum(['shooter', 'lift', 'arm', 'intake', 'claw']),
    jointIds: z.array(z.string()),
    actuatorIds: z.array(z.string()),
    transmissionIds: z.array(z.string()),
    params: z.record(z.string(), sourced(z.union([finite, z.string()]))),
  }),
]);
export type Mechanism = z.infer<typeof Mechanism>;
export type Drivetrain = Extract<Mechanism, { type: 'drivetrain' }>;

const HubDir = z.enum(['UP', 'DOWN', 'FORWARD', 'BACKWARD', 'LEFT', 'RIGHT']);
export const Sensor = z.discriminatedUnion('kind', [
  z.object({
    id: z.string(),
    kind: z.literal('imu'),
    hwName: z.string(),
    pose: Pose,
    logo: HubDir,
    usb: HubDir,
  }),
  z.object({
    id: z.string(),
    kind: z.literal('odoPod'),
    encoderOf: z.string(),
    pose: Pose,
    wheelDiameter: finite.positive(),
    ticksPerRev: finite.positive(),
    reversed: z.boolean(),
  }),
  z.object({
    id: z.string(),
    kind: z.literal('pinpoint'),
    hwName: z.string(),
    xOffset: finite,
    yOffset: finite,
    ticksPerMm: finite.positive(),
    xReversed: z.boolean(),
    yReversed: z.boolean(),
  }),
]);
export type Sensor = z.infer<typeof Sensor>;

/** Where a claw or hopper can take hold of a ball: a ball whose centre is inside this sphere can be grabbed. */
export const Grab = z.object({
  id: z.string(),
  name: z.string(),
  /** Body frame, with every joint at 0. The held ball sits here. */
  center: Vec3,
  radius: finite.positive(),
  jointId: z.string().optional(),
  takes: z.array(z.enum(['pollen', 'nectar'])).min(1),
});
export type Grab = z.infer<typeof Grab>;

/** The gamepad1 buttons a mechanism can be put on (field names of the FTC SDK's Gamepad). */
export const PAD_BUTTONS = [
  'a',
  'b',
  'x',
  'y',
  'left_bumper',
  'right_bumper',
  'left_trigger',
  'right_trigger',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'left_stick_button',
  'right_stick_button',
] as const;
export const PadButton = z.enum(PAD_BUTTONS);
export type PadButton = z.infer<typeof PadButton>;

/** One button and what it does. The driver can move it to another button. */
export const Control = z.object({
  id: z.string(),
  name: z.string(),
  button: PadButton,
  action: z.discriminatedUnion('type', [
    /** Runs motors or servos while held, or until the next press if `toggle`. */
    z.object({
      type: z.literal('power'),
      powers: z.record(z.string(), finite.min(-1).max(1)),
      toggle: z.boolean().default(false),
    }),
    /** Sends joints to a position. */
    z.object({ type: z.literal('goto'), joints: z.record(z.string(), finite) }),
    /** Takes hold of a ball, or lets go of it. A claw's fingers move with it: joint id → [open, closed]. */
    z.object({
      type: z.literal('grab'),
      grabId: z.string(),
      fingers: z.record(z.string(), z.tuple([finite, finite])).default({}),
    }),
  ]),
});
export type Control = z.infer<typeof Control>;

export const Robot = z.object({
  schemaVersion: z.literal(ROBOT_SCHEMA_VERSION),
  id: z.string(),
  name: z.string(),
  notes: z.string().default(''),
  source: z.object({
    kind: z.enum(['onshape', 'step', 'stl', 'sample']),
    ref: z.string(),
    importedAt: z.string(),
  }),
  parts: z.array(Part),
  groups: z.array(RigidGroup).min(1),
  joints: z.array(Joint),
  actuators: z.array(Actuator),
  transmissions: z.array(Transmission),
  mechanisms: z.array(Mechanism),
  /** Game-piece rollers (optional so robots saved before Milestone 3 still open). */
  rollers: z.array(Roller).default([]),
  /** For a robot a team sent in: what its buttons do, and where it holds balls. */
  controls: z.array(Control).default([]),
  grabs: z.array(Grab).default([]),
  /** Where the balls it starts a match with sit, body frame (G304: 4 POLLEN). */
  preload: z.array(Vec3).max(4).default([]),
  sensors: z.array(Sensor),
  /** Extra mass added by the team (ballast), kg, placed at the chassis centre of mass. */
  ballast: sourced(finite.nonnegative()).optional(),
  /** Chassis collision box: half extents and centre, body frame. */
  collider: z.object({ halfExtents: Vec3, center: Vec3 }),
});
export type Robot = z.infer<typeof Robot>;

/**
 * Parses and upgrades any saved robot.json to the current schema.
 * Each schema version bump adds one step here, with a fixture test, so old project files keep opening.
 */
export function migrateRobot(raw: unknown): Robot {
  const v = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (v !== ROBOT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported robot.json schemaVersion ${String(v)} (this BossingYourBot reads ${ROBOT_SCHEMA_VERSION}).`,
    );
  }
  return Robot.parse(raw);
}
