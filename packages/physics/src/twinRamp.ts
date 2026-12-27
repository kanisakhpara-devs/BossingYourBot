// Concept Bot 3's ball path: an intake and a two-ball ramp at each end → up between the two ramp belts in the middle →
// a turret's flywheel, which shoots into the HIVE or rolls the ball into the tray of a side lift, which tips it into a
// FLOWER. Joints and rollers come from robot.json (CAD). How balls move along it: ballPath.ts.
import { findServo } from '@bossingyourbot/parts-library';
import {
  BallPath,
  clamp,
  EXIT,
  FLYWHEEL,
  launchTicks as directTicks,
  MOST,
  MOUTH_OF_CELL,
  PIDF as LIGHT,
  SERVO,
  shot,
  wrap,
  type CarouselCommand,
  type CarouselState,
} from './ballPath.js';
import type { V3 } from './rollers.js';
import { GRAVITY, PIECE, type DriveSim, type PieceDef } from './sim.js';

type Ball = Pick<PieceDef, 'kind' | 'r'>;
/** Which ramp: the front one or the back one. */
type End = 0 | 1;
const ENDS: readonly End[] = [0, 1];
const NAME = ['Front', 'Back'] as const;
const WAY = [1, -1] as const;
const POLLEN = 0.0355;

// All from the CAD, m and rad, in the robot's body frame. "out" is the distance from the robot's middle to a ball.
/** The ramps' slope and the height of the peak where they meet, over the robot's middle. */
const SLOPE = (34 * Math.PI) / 180;
const PEAK = 0.1013;
/** Where the first ball waits at the gate, clear of a NECTAR that goes up in the middle. */
const FIRST = { pollen: 0.071, nectar: 0.0828 };
/** Further out than this the intake moves the balls, nearer the belt does. */
const BELT = 0.15;
/** The belt's lower side over the ramp, and what the sprung arm squeezes. */
const BELT_HIGH = 0.0577;
const SQUEEZE = 0.002;
/** Half the width the intake wheels cover. */
const MOUTH = 0.1;
/** Flywheel axle ahead of the turret's axis, and its height. */
const WHEEL = { ahead: 0.084, z: 0.294 };
/** Where the hood lets go of a ball with the hood joint at 0, about the flywheel's axle from straight behind it. */
const HOOD_END = (28 * Math.PI) / 180;
/** The tray's hinge, at the foot of its outer wall that balls rest against, its floor above that, and the wall's length. */
const TRAY = { x: 0.011, y: 0.214, z: 0.315, floor: 0.003, wall: 0.1 };
/** Robot centre to FLOWER axis when the tray tips over it. Tuned in the sim: conceptBot3.test.ts. */
const PLACE_AT = 0.33;

/** The heavy flywheel needs a stiffer loop than the light ones, or it takes a second to win back the last few percent. */
const PIDF = { ...LIGHT, p: 300 };
/** Its motor turns twice as fast as the flywheel, so that a fault cannot throw a ball much harder than a shot needs. */
const launchTicks = (speed: number) => 2 * directTicks(speed);
/** The fastest launch, m/s: 95% of what the motor's free speed gives through those gears. */
const FASTEST = 7.1;
/** Flywheel speed (as a launch speed) while there are balls but no shot: a heavy wheel is slow to spin up. */
const IDLE = 5;
/** See ramp.ts: how steeply a ball may still climb when it gets to the CELL. */
const STEEPEST = { pollen: 0.7, nectar: 0.6 };

const AXON = findServo('axon-max-mk2').freeSpeed.value;
/** Joint speeds. Servo joints: the servo's own times the CAD's gears. */
const SPEED: Record<string, number> = {
  gateFront: SERVO,
  gateBack: SERVO,
  gateCam: SERVO,
  turret: AXON / 2,
  hood: SERVO / 4,
  /** 435 RPM motor on the CAD's belt, as planned there (UNVERIFIED under load) */
  lift: 0.4,
  /** slower than its servo could, or it throws the ball past the FLOWER; empty, it goes back three times as fast */
  tray: 0.9,
  // springs (a guess; only for show)
  armFront: 0.5,
  armBack: 0.5,
  launchPlate: 0.5,
};

interface Aim {
  turret: number;
  hood: number;
  speed: number;
}
interface Riding {
  piece: number;
  out: number;
  /** How far left of the middle it is; the centering wheels take that out. */
  y: number;
}

/** How far a ball's centre is from the flywheel's axle, squeezed 1 mm. */
const reach = (r: number) => FLYWHEEL + r - 0.001;
/** Centre height of a ball that far out: on its ramp, rolling over the peak, or on the floor in front of the robot. */
function heightOn(r: number, out: number) {
  const over = r * Math.sin(SLOPE);
  if (out < over) return PEAK + Math.sqrt(r ** 2 - out ** 2);
  return Math.max(PEAK - out * Math.tan(SLOPE) + r / Math.cos(SLOPE), r);
}

export class TwinRamp extends BallPath {
  /** The balls on each ramp, the highest first. */
  private riding: [Riding[], Riding[]] = [[], []];
  private tray?: number;
  /** The ball on its way up to be shot; any other one on its way goes to or from the tray. */
  private shot?: number;
  /** The ramp the ball on its way up came from. */
  private from: End = 0;
  private aim?: Aim | string;
  private steps = 0;

  constructor(sim: DriveSim) {
    super(sim, SPEED);
    this.reset();
  }

  /** Everything home, with two pre-loads on each ramp. */
  reset() {
    for (const id of Object.keys(this.limits)) this.joints[id] = 0;
    this.travel = this.shot = this.tray = this.aim = this.drive = this.turn = undefined;
    this.status = '';
    this.riding = [[], []];
    let k = 0;
    this.sim.pieces.forEach((p, i) => {
      if (!p.onRobot || k >= MOST) return;
      this.sim.hold(i);
      const end = (k++ % 2) as End;
      this.riding[end].push({ piece: i, out: this.nearest(end, this.riding[end].length, i), y: 0 });
    });
    this.carry();
  }

  private held() {
    return [...this.riding.flat().map((b) => b.piece), this.tray, this.travel?.piece].filter(
      (i) => i !== undefined,
    );
  }

  state(): CarouselState {
    const held = this.held();
    return {
      held: held.length,
      nectar: held.filter((i) => this.ball(i).kind === 'nectar').length,
      places: true,
      backwards: false,
      status: this.status,
      target: typeof this.aim === 'object' ? launchTicks(this.aim.speed) : 0,
    };
  }

  step(cmd: CarouselCommand | undefined, dt: number): Record<string, number> {
    const { sim } = this;
    this.status = '';
    this.drive = this.turn = undefined;
    if (!cmd) {
      sim.setVelocity('launcher', 0, PIDF);
      this.carry();
      return { rampFront: 0, rampBack: 0 };
    }
    // a ball that is on its way gets there first, whatever the driver asks for next
    const shot = this.shot !== undefined;
    const placing = !shot && (cmd.place || this.travel !== undefined);
    const shooting = shot || (cmd.shoot && !placing);
    const next = this.travel?.piece ?? this.riding[this.pick('pollen') ?? 0][0]?.piece;
    // the turret keeps tracking while a ball is on its way up, so the robot can drive on
    if (this.steps++ % 4 === 0) this.aim = next === undefined ? undefined : this.solve(this.ball(next));
    const aim = typeof this.aim === 'object' ? this.aim : undefined;

    let speed = this.held().length ? (aim?.speed ?? IDLE) : 0;
    if (placing) {
      speed = this.place(dt) ?? speed;
      if (!cmd.place) this.drive = undefined;
    } else {
      if (this.move('tray', 0, 3 * dt)) this.move('lift', 0, dt);
      if (aim) {
        this.move('turret', aim.turret, dt);
        this.move('hood', aim.hood, dt);
      }
    }
    sim.setVelocity('launcher', launchTicks(speed), PIDF);
    if (shooting) this.shoot(aim, dt);
    if (!placing && !shooting) this.gate(undefined, dt);

    const powers = ENDS.map((end) => this.belt(end, cmd.intake, shooting, dt));
    this.advance(dt);
    this.carry();
    this.spring(dt);
    return { rampFront: powers[0]!, rampBack: powers[1]! };
  }

  // ---- the two ramps

  /** Runs one end's intake and belt for a step; one motor drives both. Returns its power. */
  private belt(end: End, intake: number, shooting: boolean, dt: number) {
    const { sim } = this;
    const on = this.riding[end];
    const lift = this.travel !== undefined || shooting; // both belts carry a ball up
    if (intake < 0 && !lift) return this.putOut(end, intake, dt);

    const room = on.length < MOST / 2 && this.held().length < MOST;
    if (this.intakeSpeed(end) > 0.1 && room) {
      const piece = this.atIntake(MOUTH, WAY[end]);
      if (piece >= 0) {
        const [x, y] = sim.toBody(sim.piecePosition(piece));
        sim.hold(piece);
        on.push({ piece, out: WAY[end] * x, y });
      }
    }
    if (intake > 0 && this.held().length >= MOST) this.status ||= 'Full: 4 balls is the limit';
    let moving = false;
    on.forEach((b, i) => {
      const least = this.nearest(end, i, b.piece);
      if (b.out <= least + 1e-4) return;
      moving = true;
      const go = Math.max(this.speedAt(end, b.out), 0) * dt;
      b.out = Math.max(b.out - go, least);
      b.y -= clamp(b.y, go);
    });
    return lift || moving ? 1 : room ? Math.max(intake, 0) : 0;
  }

  /** The belt and intake run backwards, and the lowest ball rolls out of that end. */
  private putOut(end: End, power: number, dt: number) {
    const { sim } = this;
    const last = this.riding[end].at(-1);
    if (!last) return power;
    const { r } = this.ball(last.piece);
    const edge = end === 0 ? this.front() : -this.back();
    const clear: V3 = [WAY[end] * (edge + r + 0.01), last.y, r + 0.002];
    if (last.out >= edge + r - 0.002) {
      this.riding[end].pop();
      const v = Math.max(-this.intakeSpeed(end), 0.2);
      sim.release(last.piece, this.world(clear), this.velocity(clear, [WAY[end] * v, 0, 0]));
    } else if (last.out > BELT && !sim.isFree(this.world(clear), r)) {
      this.status = 'No room to let a ball out';
      return 0;
    } else for (const b of this.riding[end]) b.out += Math.max(-this.speedAt(end, b.out), 0) * dt;
    return power;
  }

  /** The end whose first ball goes up next: `kind` if one of them has it. */
  private pick(kind: Ball['kind']): End | undefined {
    const ready = ENDS.filter((end) => {
      const b = this.riding[end][0];
      return b && b.out <= this.nearest(end, 0, b.piece) + 1e-3;
    });
    const wanted = (end: End) => (this.ball(this.riding[end][0]!.piece).kind === kind ? 1 : 0);
    return ready.sort(
      (a, b) => wanted(b) - wanted(a) || this.riding[b].length - this.riding[a].length || a - b,
    )[0];
  }

  /** Opens one end's gate and shuts the other, or shuts both. True once it is done. */
  private gate(open: End | undefined, dt: number) {
    return [
      this.move('gateFront', open === 0 ? Infinity : 0, dt),
      this.move('gateBack', open === 1 ? -Infinity : 0, dt),
      this.move('gateCam', open === undefined ? 0 : WAY[open] * Infinity, dt),
    ].every(Boolean);
  }

  /** Sends an end's first ball up; `then` gets it where the hood lets go. */
  private feed(end: End, then: (piece: number, at: V3) => void) {
    const { piece } = this.riding[end].shift()!;
    this.from = end;
    this.send(
      piece,
      this.wayUp(piece),
      () => this.upSpeed(),
      () => then(piece, this.wayUp(piece).at(-1)!),
    );
  }

  /** Up the last bit of ramp, over its peak, up the middle and round the flywheel, for where the turret is now. */
  private wayUp(piece: number): V3[] {
    const { r, kind } = this.ball(piece);
    const way = WAY[this.from];
    const ramp = [1, 0.75, 0.5, 0.25, 0].map((f): V3 => {
      const out = f * FIRST[kind];
      return [way * out, 0, heightOn(r, out)];
    });
    const meet = Math.acos(Math.min(WHEEL.ahead / reach(r), 1));
    const end = HOOD_END + this.joints.hood!;
    const round = [0, 0.25, 0.5, 0.75, 1].map((f) => this.onFlywheel(r, -meet + f * (end + meet)));
    return [...ramp, ...round];
  }

  // ---- what the driver asked for

  private shoot(aim: Aim | undefined, dt: number) {
    const { sim } = this;
    if (this.travel) {
      this.travel.path = this.wayUp(this.travel.piece);
      this.status = 'Shooting';
      return;
    }
    const end = this.pick('pollen');
    if (end === undefined) {
      this.status = this.riding.flat().length
        ? 'Loading'
        : this.tray === undefined
          ? 'Nothing to shoot'
          : 'The last ball is on the lift: place it in a FLOWER';
      return;
    }
    if (!aim) {
      this.status = typeof this.aim === 'string' ? this.aim : 'Aiming';
      return;
    }
    this.status = 'Aiming';
    // the turret stops 10° short of straight back on each side; the robot turns itself for those
    const over = Math.abs(aim.turret) - this.limits.turret![1];
    if (over > 0) {
      this.turn = clamp(Math.sign(aim.turret) * (0.2 + 3 * over), 0.6);
      return;
    }
    const want = launchTicks(aim.speed);
    if (
      !this.gate(end, dt) ||
      Math.abs(this.joints.turret! - aim.turret) > 0.02 ||
      Math.abs(this.joints.hood! - aim.hood) > 0.01 ||
      Math.abs(sim.getVelocity('launcher') - want) > 0.015 * want
    )
      return;
    this.shot = this.riding[end][0]!.piece;
    this.feed(end, (piece, at) => {
      this.shot = undefined;
      const v = sim.rollerSpeed('flywheel') * FLYWHEEL * EXIT;
      const q = HOOD_END + this.joints.hood!;
      const turret = this.joints.turret!;
      const flat = v * Math.sin(q);
      const out: V3 = [flat * Math.cos(turret), flat * Math.sin(turret), v * Math.cos(q)];
      sim.release(piece, this.world(at), this.velocity(at, out), true);
      sim.slowRoller('flywheel', PIECE.mass[this.ball(piece).kind] * v * FLYWHEEL);
    });
  }

  /** Places in the nearest FLOWER. Returns the launch speed the flywheel should have, if not the usual one. */
  private place(dt: number): number | undefined {
    const { sim } = this;
    const down = () => {
      if (this.move('tray', 0, 3 * dt)) this.move('lift', 0, dt);
      return undefined;
    };
    if (!this.held().length) {
      this.status = 'Nothing to place';
      return down();
    }
    // the tray tips over the robot's left side, so that side has to face the wall
    const lined = this.toFlower({ face: Math.PI / 2, aside: TRAY.x, at: PLACE_AT, room: 0.14 });
    if (lined === undefined) return down();

    if (this.tray === undefined) {
      if (this.joints.tray! > 0 || this.joints.lift! > 0) {
        if (this.travel) this.status = 'Placing';
        else down();
        return undefined;
      }
      // NECTAR first: only NECTAR makes a FLOWER count
      const end = this.travel ? this.from : this.pick('nectar');
      if (end === undefined) return undefined;
      const piece = this.travel?.piece ?? this.riding[end][0]!.piece;
      const { r } = this.ball(piece);
      const turned = this.move('turret', Math.atan2(TRAY.y - r, TRAY.x), dt);
      const low = this.move('hood', Infinity, dt);
      const open = this.gate(end, dt);
      const hop = this.hop(r);
      const want = launchTicks(hop.speed);
      if (!this.travel && turned && low && open && Math.abs(sim.getVelocity('launcher') - want) < 0.05 * want)
        this.feed(end, () =>
          this.send(
            piece,
            hop.path,
            () => hop.speed,
            () => (this.tray = piece),
          ),
        );
      return hop.speed;
    }
    this.gate(undefined, dt);
    // the launcher has to be out of the tray's way before it goes up
    const away = this.move('turret', 0, dt);
    if (!(away && this.move('lift', Infinity, dt)) || (!lined && this.joints.tray === 0)) return undefined;
    this.status = 'Placing';
    if (!this.move('tray', Infinity, dt)) return undefined;
    const piece = this.tray;
    const { r } = this.ball(piece);
    this.tray = undefined;
    // down the tray's outer wall, which is a slide now, and off its end
    const lip = this.inTray(-r, TRAY.wall);
    const tip = this.joints.tray!;
    this.send(
      piece,
      [this.trayAt(r), lip],
      () => 0.25,
      () =>
        sim.release(
          piece,
          this.world(lip),
          this.velocity(lip, [0, 0.25 * Math.sin(tip), 0.25 * Math.cos(tip)]),
        ),
    );
    return undefined;
  }

  // ---- where balls are, body frame

  private ball(i: number): Ball {
    return this.sim.pieces[i]!;
  }

  /** A ball between a moving wheel or belt and a floor that stands still rolls at half its speed. */
  private intakeSpeed(end: End) {
    return (this.sim.rollerSpeed(`intake${NAME[end]}`) * 0.03) / 2;
  }

  private beltSpeed(end: End) {
    return this.sim.rollerSpeed(`ramp${NAME[end]}`) * 0.0138;
  }

  private speedAt(end: End, out: number) {
    return out > BELT ? this.intakeSpeed(end) : this.beltSpeed(end) / 2;
  }

  /** Between the two belts in the middle a ball goes as fast as they do on average. */
  private upSpeed() {
    const mine = this.beltSpeed(this.from);
    return this.travel!.s < FIRST.nectar ? mine / 2 : (mine + this.beltSpeed(this.from ? 0 : 1)) / 2;
  }

  private onRamp(end: End, { piece, out, y }: Riding): V3 {
    return [WAY[end] * out, y, heightOn(this.ball(piece).r, out)];
  }

  /** How near the middle ball number `i` of an end can get: to the gate, or until it touches the one ahead. */
  private nearest(end: End, i: number, piece: number) {
    const { r, kind } = this.ball(piece);
    const ahead = this.riding[end][i - 1];
    if (!ahead) return FIRST[kind];
    const other = this.ball(ahead.piece).r;
    const z = heightOn(other, ahead.out);
    let out = ahead.out + 0.6 * (r + other);
    while (Math.hypot(out - ahead.out, heightOn(r, out) - z) < r + other) out += 5e-4;
    return out;
  }

  /** A ball `q` rad round the flywheel from straight behind it, toward the top. */
  private onFlywheel(r: number, q: number): V3 {
    const ahead = WHEEL.ahead - reach(r) * Math.cos(q);
    const turret = this.joints.turret!;
    return [ahead * Math.cos(turret), ahead * Math.sin(turret), WHEEL.z + reach(r) * Math.sin(q)];
  }

  /** The slow throw from the hood, right down, into the tray: its speed and path. */
  private hop(r: number): { speed: number; path: V3[] } {
    const q = HOOD_END + this.limits.hood![1];
    const from = this.onFlywheel(r, HOOD_END + this.joints.hood!);
    const to = this.trayAt(r);
    const [d, h] = [Math.hypot(to[0] - from[0], to[1] - from[1]), to[2] - from[2]];
    const tan = 1 / Math.tan(q);
    const flat = Math.sqrt((GRAVITY * d ** 2) / (2 * Math.max(d * tan - h, 0.01)));
    const path = [0, 0.25, 0.5, 0.75, 1].map((f): V3 => {
      const t = (f * d) / flat;
      const z = from[2] + flat * tan * t - (GRAVITY * t ** 2) / 2;
      return [from[0] + f * (to[0] - from[0]), from[1] + f * (to[1] - from[1]), z];
    });
    return { speed: flat / Math.sin(q), path };
  }

  /** A point `y` outside and `z` above the tray's hinge, after the lift and the tip. */
  private inTray(y: number, z: number): V3 {
    const [c, s] = [Math.cos(this.joints.tray!), Math.sin(this.joints.tray!)];
    return [TRAY.x, TRAY.y + y * c + z * s, TRAY.z + this.joints.lift! - y * s + z * c];
  }

  private trayAt(r: number): V3 {
    return this.inTray(-r, TRAY.floor + r);
  }

  private carry() {
    const { sim } = this;
    for (const end of ENDS)
      for (const b of this.riding[end]) sim.carry(b.piece, this.world(this.onRamp(end, b)));
    if (this.tray !== undefined) sim.carry(this.tray, this.world(this.trayAt(this.ball(this.tray).r)));
  }

  /** The sprung belt arms and back plate give way to the balls. */
  private spring(dt: number) {
    const up = this.travel ? this.ball(this.travel.piece).r : 0;
    for (const end of ENDS) {
      const r = Math.max(up, ...this.riding[end].map((b) => (b.out < BELT ? this.ball(b.piece).r : 0)));
      this.move(`arm${NAME[end]}`, 2 * r - BELT_HIGH - SQUEEZE, dt);
    }
    this.move('launchPlate', 2 * (up - POLLEN), dt);
  }

  // ---- aiming

  /** The shot into the red HIVE's up CELL from here at this speed, or what the driver has to change to get one. */
  private solve(ball: Ball): Aim | string {
    const cell = this.openCell(this.world([0, 0, 0]));
    if (typeof cell === 'string') return cell;
    const [vx, vy] = this.velocity(this.onFlywheel(ball.r, HOOD_END + this.joints.hood!), [0, 0, 0]);
    const from = (hood: number) => {
      const q = HOOD_END + hood;
      return {
        out: WHEEL.ahead - reach(ball.r) * Math.cos(q),
        h: MOUTH_OF_CELL.z - WHEEL.z - reach(ball.r) * Math.sin(q),
      };
    };
    const [lo, hi] = this.limits.hood!;
    let time = 0;
    let aim: Aim | undefined;
    // the ball keeps the robot's own speed, so aim beside the CELL by what that adds up to before it lands
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = [cell[0] - vx * time, cell[1] - vy * time];
      const away = Math.hypot(dx, dy);
      // come down into the mouth square to it (30° below level) if the hood allows
      const flat = from(0);
      const slope = (2 * flat.h) / (away - flat.out) + Math.tan(Math.PI / 6);
      const hood = Math.min(Math.max(Math.PI / 2 - Math.atan(slope) - HOOD_END, lo), hi);
      const { out, h } = from(hood);
      const d = away - out;
      const tan = 1 / Math.tan(HOOD_END + hood);
      if (d <= 0 || (2 * h) / d - tan > STEEPEST[ball.kind]) return 'Back away from your HIVE';
      const throwIt = shot(d, h, tan, ball);
      if (!throwIt || throwIt.speed > FASTEST) return 'Too far from your HIVE';
      time = throwIt.time;
      aim = { turret: wrap(Math.atan2(dy, dx) - this.sim.pose().heading), hood, speed: throwIt.speed };
    }
    return aim!;
  }
}
