// Concept Bot 2's ball path: a floating intake → a belt that rolls balls up a ramp, over a sprung floor → a gate → twin
// flywheels, which throw them out of the back at a fixed angle. It takes POLLEN and NECTAR alike and turns its whole
// body to aim. Joints and rollers come from robot.json (CAD). How balls move along it: ballPath.ts.
import {
  BallPath,
  clamp,
  EXIT,
  FLYWHEEL,
  launchTicks,
  MOST,
  MOUTH_OF_CELL,
  PIDF,
  SERVO,
  shotSpeed,
  wrap,
  type CarouselCommand,
  type CarouselState,
} from './ballPath.js';
import type { V3 } from './rollers.js';
import { PIECE, type DriveSim, type PieceDef } from './sim.js';

type Ball = Pick<PieceDef, 'kind' | 'r'>;
const POLLEN = 0.0355;

// All from the CAD, m and rad, in the robot's body frame. "up" is the distance up the ramp, 0 where the flywheels are.
/** The ramp's slope, and the point its distances and heights are measured from. */
const SLOPE = (31 * Math.PI) / 180;
const TOP = { x: -0.12249 + 0.031595 * Math.sin(SLOPE), z: 0.21828 - 0.031595 * Math.cos(SLOPE) };
/** The lower drum's centre up the ramp and above it, and the drum's radius with the belt, less 1.5 mm of squeeze. */
const DRUM = { up: -0.26, high: 0.0796, radius: 0.0125 };
/** Below this the intake moves the balls, above it the belt does. */
const BELT = -0.29;
/** The gate's front face. */
const GATE = -0.0225;
/** Where each sprung floor section ends, from the bottom up. */
const PADS = [-0.232, -0.1876, -0.1432, -0.0988, -0.053, -0.008];
/** Round the flywheels: where a ball meets the launch plate and where it leaves it, about their axle; then the last bit. */
const LAUNCH = { from: (-59 * Math.PI) / 180, to: (-25 * Math.PI) / 180, on: 0.012 };
/** The shot's angle above level, out of the back. */
const TILT = Math.PI / 2 + LAUNCH.to;
/** Intake wheel axle and radius, less 5 mm of squeeze. */
const WHEEL = { x: 0.19, z: 0.095, radius: 0.025 };
/** Half the width the intake wheels cover. */
const MOUTH = 0.088;

/**
 * How steeply a ball may still climb, per metre toward the CELL, when it gets there: from closer it hits the CELL's outer
 * lip from below, a NECTAR sooner. And how far to the side a shot still goes in. Measured in the sim: PHYSICS_MODEL.md.
 */
const STEEPEST = { pollen: 0.7, nectar: 0.6 };
const ALONG = 2;

/** Joint speeds: the servo's own, and rubber bands (a guess; only for show). */
const SPEED: Record<string, number> = {
  gate: SERVO,
  launchPlate: 0.5,
  intakeFloat: 0.5,
  ...Object.fromEntries(PADS.map((_, i) => [`pad${i + 1}`, 0.5])),
};

/** How far a ball's centre is from the flywheels' axle: it sits in the 24 mm gap between them, squashed 1 mm. */
const reach = (r: number) => FLYWHEEL - 0.001 + Math.sqrt(r ** 2 - 0.012 ** 2);
/** Height of a ball's centre over the ramp: on its rails, or pressed down to the belt's lower side. */
function height(r: number, up: number) {
  const free = r - 0.0039;
  const past = Math.min(up - DRUM.up, 0);
  const touch = DRUM.radius + r;
  return Math.abs(past) < touch ? Math.min(free, DRUM.high - Math.sqrt(touch ** 2 - past ** 2)) : free;
}
/** Centre of a ball `up` the ramp. Further down than the ramp goes, it is on the floor in front of the robot. */
function onRamp(r: number, up: number, y = 0): V3 {
  const h = height(r, up);
  const [c, s] = [Math.cos(SLOPE), Math.sin(SLOPE)];
  return [TOP.x - up * c + h * s, y, Math.max(TOP.z + up * s + h * c, r)];
}

interface Aim {
  heading: number;
  speed: number;
}
interface Riding {
  piece: number;
  up: number;
  /** How far left of the middle it is; the centering wheels take that out. */
  y: number;
}

export class Ramp extends BallPath {
  /** The balls on the ramp, the highest first. */
  private riding: Riding[] = [];
  private aim?: Aim | string;
  private steps = 0;
  private backwards = false;
  private readonly flywheels: V3;

  constructor(sim: DriveSim) {
    super(sim, SPEED);
    this.flywheels = [...sim.robot.rollers.find((r) => r.id === 'flywheelLeft')!.center];
    this.reset();
  }

  /** Everything home, with the pre-loads behind the gate. */
  reset() {
    for (const id of Object.keys(this.limits)) this.joints[id] = 0;
    this.travel = this.aim = this.drive = undefined;
    this.status = '';
    this.backwards = false;
    this.riding = [];
    this.sim.pieces.forEach((p, i) => {
      if (!p.onRobot || this.riding.length >= MOST) return;
      this.sim.hold(i);
      this.riding.push({ piece: i, up: this.highest(this.riding.length, p.r), y: 0 });
    });
    this.carry();
  }

  state(): CarouselState {
    const held = [...this.riding.map((b) => b.piece), ...(this.travel ? [this.travel.piece] : [])];
    return {
      held: held.length,
      nectar: held.filter((i) => this.ball(i).kind === 'nectar').length,
      places: false,
      backwards: this.backwards,
      status: this.status,
      target: typeof this.aim === 'object' ? launchTicks(this.aim.speed) : 0,
    };
  }

  step(cmd: CarouselCommand | undefined, dt: number): Record<string, number> {
    const { sim } = this;
    this.status = '';
    this.drive = undefined;
    const shooting = cmd?.shoot ?? false;
    if (!shooting) this.backwards = false; // but not after the last ball: the driver watches it go in
    const front = this.riding[0];
    // a ball on its way through the flywheels keeps the aim it had
    if (this.steps++ % 8 === 0 && !this.travel) this.aim = front && this.solve(this.ball(front.piece));
    const aim = typeof this.aim === 'object' ? this.aim : undefined;
    const ticks = shooting && aim ? launchTicks(aim.speed) : 0;
    for (const id of ['launcher', 'launcher2']) sim.setVelocity(id, ticks, PIDF);

    let powers = { intake: 0, ramp: 0 };
    if (cmd) {
      if (shooting) this.shoot(aim, dt);
      if (!shooting && !this.travel) this.move('gate', 0, dt);
      if (cmd.intake < 0 && !shooting) powers = this.putOut(cmd.intake, dt);
      else {
        if (cmd.intake > 0) this.takeIn();
        const moving = this.climb(dt);
        powers = { intake: Math.max(cmd.intake, moving ? 1 : 0), ramp: moving || this.travel ? 1 : 0 };
      }
      if (cmd.place && !shooting) this.status = 'This robot cannot place in FLOWERs';
      this.advance(dt);
    }
    this.carry();
    this.spring(dt);
    return powers;
  }

  // ---- what the driver asked for

  private takeIn() {
    const { sim } = this;
    if (this.riding.length + (this.travel ? 1 : 0) >= MOST) {
      this.status = 'Full: 4 balls is the limit';
      return;
    }
    if (this.intakeSpeed() < 0.1) return;
    const piece = this.atIntake(MOUTH);
    if (piece < 0) return;
    const { r } = this.ball(piece);
    const [x, y] = sim.toBody(sim.piecePosition(piece));
    sim.hold(piece);
    this.riding.push({ piece, up: this.upAt(x, r), y });
  }

  /** Rolls every ball up as far as it can go. True while any still moves. */
  private climb(dt: number) {
    let moving = false;
    this.riding.forEach((b, i) => {
      const most = this.highest(i, this.ball(b.piece).r);
      if (b.up >= most - 1e-4) return;
      moving = true;
      const go = Math.max(b.up < BELT ? this.intakeSpeed() : this.beltSpeed(), 0) * dt;
      b.up = Math.min(b.up + go, most);
      b.y -= clamp(b.y, go);
    });
    return moving;
  }

  /** Everything runs backwards, and the lowest ball rolls out of the front. */
  private putOut(power: number, dt: number) {
    const { sim } = this;
    const last = this.riding.at(-1);
    if (last) {
      const { r } = this.ball(last.piece);
      const out: V3 = [this.front() + r + 0.01, last.y, r + 0.002];
      if (onRamp(r, last.up)[0] >= out[0] - 0.012) {
        this.riding.pop();
        const speed = Math.max(-this.intakeSpeed(), 0.2);
        sim.release(last.piece, this.world(out), this.velocity(out, [speed, 0, 0]));
      } else if (last.up < BELT && !sim.isFree(this.world(out), r)) {
        this.status = 'No room in front to let a ball out';
        return { intake: 0, ramp: 0 };
      } else
        for (const b of this.riding)
          b.up -= Math.max(-(b.up < BELT ? this.intakeSpeed() : this.beltSpeed()), 0) * dt;
    }
    return { intake: power, ramp: power };
  }

  private shoot(aim: Aim | undefined, dt: number) {
    const { sim } = this;
    if (this.travel) {
      this.status = 'Shooting';
      this.drive = { forward: 0, left: 0, turn: 0 };
      return;
    }
    const front = this.riding[0];
    if (!front || !aim) {
      this.move('gate', 0, dt);
      this.status = !front ? 'Nothing to shoot' : typeof this.aim === 'string' ? this.aim : '';
      return;
    }
    const turn = wrap(aim.heading - sim.pose().heading);
    this.drive = { forward: 0, left: 0, turn: clamp(3 * turn, 0.6) };
    this.status = 'Aiming';
    this.backwards = true;
    const want = launchTicks(aim.speed);
    const { r } = this.ball(front.piece);
    const open = Math.abs(turn) < 0.1 ? this.move('gate', Infinity, dt) : false;
    if (
      !open ||
      Math.abs(turn) > 0.015 ||
      sim.robotSpeed() > 0.05 ||
      front.up < this.highest(0, r) - 1e-3 ||
      Math.abs(sim.getVelocity('launcher') - want) > 0.015 * want
    )
      return;
    this.riding.shift();
    this.launch(front);
  }

  /** The belt pushes the ball between the flywheels and the launch plate, and they throw it. */
  private launch({ piece, up }: Riding) {
    const { sim } = this;
    const { r, kind } = this.ball(piece);
    const [fx, , fz] = this.flywheels;
    const round = [0, 0.25, 0.5, 0.75, 1].map((f): V3 => {
      const a = LAUNCH.from + f * (LAUNCH.to - LAUNCH.from);
      return [fx - reach(r) * Math.cos(a), 0, fz + reach(r) * Math.sin(a)];
    });
    const end = round.at(-1)!;
    const at: V3 = [end[0] - LAUNCH.on * Math.cos(TILT), 0, end[2] + LAUNCH.on * Math.sin(TILT)];
    this.send(
      piece,
      [onRamp(r, up), onRamp(r, -0.008), ...round, at],
      () => this.beltSpeed(),
      () => {
        const v = sim.rollerSpeed('flywheelLeft') * FLYWHEEL * EXIT;
        sim.release(
          piece,
          this.world(at),
          this.velocity(at, [-v * Math.cos(TILT), 0, v * Math.sin(TILT)]),
          true,
        );
        // one shaft with a motor at each end, so each half gives half
        for (const id of ['flywheelLeft', 'flywheelRight'])
          sim.slowRoller(id, (PIECE.mass[kind] * v * FLYWHEEL) / 2);
      },
    );
  }

  // ---- where balls are, body frame

  private ball(i: number): Ball {
    return this.sim.pieces[i]!;
  }

  /** A ball between a moving wheel or belt and a floor that stands still rolls at half its speed. */
  private intakeSpeed() {
    return (this.sim.rollerSpeed('intakeRoller') * 0.03) / 2;
  }

  private beltSpeed() {
    return (this.sim.rollerSpeed('rampDrum') * 0.014) / 2;
  }

  /** How far up a ball with its centre at `x` in front of the ramp is. */
  private upAt(x: number, r: number) {
    return (TOP.x + height(r, -1) * Math.sin(SLOPE) - x) / Math.cos(SLOPE);
  }

  /** How far up ball number `i` can go: to the gate, or until it touches the one ahead. */
  private highest(i: number, r: number) {
    const ahead = this.riding[i - 1];
    if (!ahead) return GATE - r;
    const other = this.ball(ahead.piece).r;
    const [ax, , az] = onRamp(other, ahead.up);
    let up = ahead.up - 0.9 * (r + other);
    for (;;) {
      const [x, , z] = onRamp(r, up);
      if (Math.hypot(x - ax, z - az) >= r + other) return up;
      up -= 5e-4;
    }
  }

  private carry() {
    for (const { piece, up, y } of this.riding)
      this.sim.carry(piece, this.world(onRamp(this.ball(piece).r, up, y)));
  }

  /** The sprung parts give way to the balls that push on them. */
  private spring(dt: number) {
    const dips = PADS.map(() => 0);
    let lift = 0;
    for (const { piece, up } of this.riding) {
      const { r } = this.ball(piece);
      const pad = PADS.findIndex((end) => up < end);
      if (pad >= 0) dips[pad] = Math.max(dips[pad]!, r - 0.0039 - height(r, up));
      const [x, , z] = onRamp(r, up);
      const over = (r + WHEEL.radius) ** 2 - (x - WHEEL.x) ** 2;
      if (over > 0) lift = Math.max(lift, z + Math.sqrt(over) - WHEEL.z);
    }
    dips.forEach((dip, i) => this.move(`pad${i + 1}`, dip, dt));
    this.move('intakeFloat', lift, dt);
    const r = this.travel ? this.ball(this.travel.piece).r : POLLEN;
    this.move('launchPlate', reach(r) + r - reach(POLLEN) - POLLEN, dt);
  }

  // ---- aiming

  /** The shot into the red HIVE's up CELL from here, or what the driver has to change to get one. */
  private solve(ball: Ball): Aim | string {
    const cell = this.openCell(this.world([0, 0, 0]), ALONG);
    if (typeof cell === 'string') return cell;
    const [dx, dy] = cell;
    const [fx, , fz] = this.flywheels;
    const a = LAUNCH.to;
    // the robot turns about its middle, so the back of it always ends up this much nearer
    const back = reach(ball.r) * Math.cos(a) - fx + LAUNCH.on * Math.cos(TILT);
    const d = Math.hypot(dx, dy) - back;
    const h = MOUTH_OF_CELL.z - fz - reach(ball.r) * Math.sin(a) - LAUNCH.on * Math.sin(TILT);
    const tan = Math.tan(TILT);
    const climb = ((2 * h) / d - tan) * (Math.hypot(dx, dy) / Math.abs(dy));
    if (d <= 0 || climb > STEEPEST[ball.kind]) return 'Back away from your HIVE';
    const speed = shotSpeed(d, h, tan, ball);
    return speed === undefined ? 'Too far from your HIVE' : { heading: Math.atan2(dy, dx) + Math.PI, speed };
  }
}
