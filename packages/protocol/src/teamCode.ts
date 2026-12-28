// A team's own FTC code running on the simulated robot: the backend compiles and runs it (packages/backend/src/teamCode).

export interface OpModeInfo {
  /** Its class. */
  id: string;
  /** What the Driver Station shows. */
  name: string;
  group: string;
  auto: boolean;
  /** The TeleOp an auto asks for after it (preselectTeleOp). */
  next?: string;
}

export interface CodeProblem {
  file: string;
  line: number;
  message: string;
}

export interface TeamCodeState {
  /** closed: no project. busy: `step` says with what. broken: it does not compile, or cannot be opened. */
  project: 'closed' | 'busy' | 'broken' | 'ready';
  /** The folder. */
  path?: string;
  step?: string;
  /** Why it is broken, when it is not in the code. */
  trouble?: string;
  problems: CodeProblem[];
  opModes: OpModeInfo[];
  /** init: Init was pressed, and its code is getting ready. waiting: for Start. */
  running: 'no' | 'init' | 'waiting' | 'running' | 'stopping';
  /** The OpMode that runs, or that ran last. */
  opMode?: string;
  /** Why the last one stopped, if it was not asked to. */
  crash?: string;
}

/** What the code wants from one motor. */
export interface MotorCommand {
  mode: 'RUN_WITHOUT_ENCODER' | 'RUN_USING_ENCODER' | 'RUN_TO_POSITION' | 'STOP_AND_RESET_ENCODER';
  /** -1 to 1, with the code's direction already in it: the way the shaft turns. */
  p: number;
  /** ticks/s, when setVelocity decides instead of p. */
  v?: number;
  /** Target position, ticks. */
  g: number;
  brake: boolean;
  /** How many times the encoder has been reset. */
  resets: number;
  /** Velocity PIDF, as the hub has it. */
  k: [number, number, number, number];
  /** Position P. */
  kp: number;
}

/** Everything the code wants, by the names it uses. */
export interface HubCommand {
  m: Record<string, MotorCommand>;
  /** Servo positions, 0 to 1; null until the code sets one. */
  s: Record<string, number | null>;
  /** Continuous servos, -1 to 1. */
  c: Record<string, number>;
}

/** What the code can know about the robot. */
export interface HubSense {
  /** Ticks, ticks/s, and the reset this counts from. */
  m: Record<string, [number, number, number]>;
  /** x, y (m), heading (rad), vx, vy (m/s), spin (rad/s), in the field's frame. */
  p: [number, number, number, number, number, number];
  /** Battery, V. */
  b: number;
  /** gamepad1, by the SDK's field names. */
  g: Record<string, number | boolean>;
}

export type TeamCodeRequest =
  | { type: 'team.open'; path: string }
  | { type: 'team.close' }
  | { type: 'team.init'; opMode: string }
  | { type: 'team.start' }
  | { type: 'team.stop' }
  /** From the physics worker, which is the one that also wants team.command. */
  | { type: 'team.sense'; sense: HubSense };

export type TeamCodeMessage =
  | { type: 'team.state'; state: TeamCodeState }
  | { type: 'team.telemetry'; lines: string[] }
  | { type: 'team.log'; line: string }
  | { type: 'team.command'; command: HubCommand };
