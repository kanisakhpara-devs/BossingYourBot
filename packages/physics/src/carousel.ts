// Concept Bot 1's ball path: intake → four-pocket carousel → feed rollers → turret flywheel, or carousel → gate →
// cradle, which a four-stage lift raises and tips over a FLOWER. Joints and rollers come from robot.json (CAD).
// How balls move along it: ballPath.ts.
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
import { FLOWERS, PIECE, type DriveSim } from './sim.js';

const QUARTER = Math.PI / 2;
/** Carousel axle and pocket circle, body frame, and the pocket floor, m (CAD). */
const STAR = { x: 0.05, radius: 0.072, floor: 0.045 };
/** Where a pocket meets the intake, the feed rollers and the gate, rad about the carousel axle. */
const FRONT = 0;
const FEED = Math.PI;
const GATE = (-3 * Math.PI) / 4;
/** Half the width the intake wheels cover, m. */
const MOUTH = 0.083;
/** Ball centre at rest in the cradle, m from the robot's origin (CAD); its height is a radius above the floor. */
const CRADLE = { x: -0.175, y: -0.068, floor: 0.044, back: 0.007, lip: 0.067 };
/** Centre of a POLLEN between the flywheel and the hood, m from the flywheel's axle; the hood ends here at 0, rad. */
const HOOD = { radius: 0.0825, end: (28 * Math.PI) / 180 };
const LIFTS = ['lift1', 'lift2', 'lift3', 'lift4'];
/** Each lift stage, m/s: the 312 RPM motor on a 12 mm spool at 80% of its free speed (UNVERIFIED under load). */
const LIFT_SPEED = 0.8 * 32.67 * 0.012;
/** Joint speeds. Servo joints, rad/s: the servo's own times the CAD's gears. */
const SPEED: Record<string, number> = {
  carousel: SERVO,
  gate: SERVO * (12 / 121),
  turret: SERVO * (24 / 104),
  hood: SERVO * (12.5 / 71.5),
  cradle: SERVO,
  ...Object.fromEntries(LIFTS.map((id) => [id, LIFT_SPEED])),
};
/** Robot centre to FLOWER axis when the cradle tips over it, m. Tuned in the sim: carousel.test.ts. */
const PLACE_AT = 0.328;
/** A FLOWER with a ball centred above this is full, m. */
const FULL = 0.46;

interface Aim {
  turret: number;
  hood: number;
  speed: number;
}

export class Carousel extends BallPath {
  private pockets: (number | undefined)[] = [];
  private cradle?: number;
  private aim?: Aim | string;
  private steps = 0;

  constructor(sim: DriveSim) {
    super(sim, SPEED);
    this.reset();
  }

  /** Everything home, with the pre-loads in the pockets. */
  reset() {
    for (const id of Object.keys(this.limits)) this.joints[id] = 0;
    this.pockets = Array.from({ length: MOST }, () => undefined);
    this.cradle = this.travel = this.aim = this.drive = undefined;
    let k = 0;
    this.sim.pieces.forEach((p, i) => {
      if (!p.onRobot || k >= MOST) return;
      this.sim.hold(i);
      this.pockets[k++] = i;
    });
    this.carry();
  }

  state(): CarouselState {
    const held = this.held();
    return {
      held: held.length,
      nectar: held.filter((i) => this.sim.pieces[i]!.kind === 'nectar').length,
      places: true,
      backwards: false,
      status: this.status,
      target: typeof this.aim === 'object' ? launchTicks(this.aim.speed) : 0,
    };
  }

  private held() {
    return [...this.pockets, this.cradle, this.travel?.piece].filter((i) => i !== undefined);
  }

  private kind(i: number | undefined) {
    return i === undefined ? undefined : this.sim.pieces[i]!.kind;
  }

  /** One physics step. Returns the powers of its motors. `cmd` is undefined while the robot is disabled. */
  step(cmd: CarouselCommand | undefined, dt: number): Record<string, number> {
    this.status = '';
    this.drive = undefined;
    const { sim } = this;
    if (!cmd) {
      sim.setVelocity('launcher', 0, PIDF);
      this.carry();
      return { intake: 0, feed: 0 };
    }
    const placing = cmd.place;
    const shooting = cmd.shoot && !placing;
    const pollen = this.pockets.some((i) => this.kind(i) === 'pollen');
    if (this.steps++ % 8 === 0) this.aim = pollen || this.travel ? this.solve() : undefined;
    const aim = typeof this.aim === 'object' ? this.aim : undefined;
    if (aim) {
      this.move('turret', aim.turret, dt);
      this.move('hood', aim.hood, dt);
    }
    if (shooting && aim) sim.setVelocity('launcher', launchTicks(aim.speed), PIDF);
    else sim.setVelocity('launcher', 0, PIDF);

    if (placing) this.place(dt);
    else {
      this.move('cradle', 0, dt);
      if (this.joints.cradle === 0) this.lift(0, dt);
    }
    if (shooting) this.shoot(aim, dt);
    else if (!placing) this.collect(cmd.intake, dt);
    if (!placing && !this.travel) this.move('gate', 0, dt);

    this.advance(dt);
    this.carry();
    return { intake: cmd.intake, feed: shooting ? 1 : 0 };
  }

  // ---- joints

  private lift(to: number, dt: number) {
    return LIFTS.map((id) => this.move(id, to, dt)).every(Boolean);
  }

  /** Turns the nearest pocket that fits to a station; returns it once it is there. */
  private index(station: number, fits: (piece: number | undefined) => boolean, dt: number) {
    if (this.travel) return undefined; // a ball is half way into or out of a pocket
    // the axle turns half a turn each way, so some pockets have to go the long way round
    const turns = this.pockets.flatMap((piece, k) => {
      if (!fits(piece)) return [];
      const to = wrap(station - k * QUARTER);
      return (Math.abs(to) > Math.PI - 1e-6 ? [Math.PI, -Math.PI] : [to]).map((q) => ({ k, q }));
    });
    const from = this.joints.carousel!;
    turns.sort((a, b) => Math.abs(a.q - from) - Math.abs(b.q - from));
    const best = turns[0];
    if (!best) return undefined;
    const there = Math.abs(best.q - from) < 1e-3;
    // an open gate would let the wrong ball out
    if (!there && !this.move('gate', 0, dt)) return undefined;
    return this.move('carousel', best.q, dt) ? best.k : undefined;
  }

  // ---- what the driver asked for

  private collect(power: number, dt: number) {
    const { sim } = this;
    const speed = () => Math.abs(sim.rollerSpeed('intakeLower')) * 0.024;
    if (power < 0) {
      const k = this.index(FRONT, (i) => i !== undefined, dt);
      if (k === undefined || speed() < 0.1) return;
      const piece = this.pockets[k]!;
      const r = sim.pieces[piece]!.r;
      const out: V3 = [this.front() + r + 0.01, 0, r + 0.002];
      if (!sim.isFree(this.world(out), r)) {
        this.status = 'No room in front to let a ball out';
        return;
      }
      this.pockets[k] = undefined;
      this.send(piece, [this.pocketAt(k, r), [0.2, 0, r + 0.03], out], speed, () =>
        sim.release(piece, this.world(out), this.velocity(out, [speed(), 0, 0])),
      );
      return;
    }
    if (this.held().length >= MOST) {
      if (power > 0) this.status = 'Full: 4 balls is the limit';
      return;
    }
    const k = this.index(FRONT, (i) => i === undefined, dt);
    if (power <= 0 || k === undefined || speed() < 0.1) return;
    const piece = this.atIntake(MOUTH);
    if (piece < 0) return;
    const r = sim.pieces[piece]!.r;
    const from = sim.toBody(sim.piecePosition(piece));
    sim.hold(piece);
    this.send(piece, [from, [0.2, from[1] / 2, r + 0.03], this.pocketAt(k, r)], speed, () => {
      this.pockets[k] = piece;
    });
  }

  private shoot(aim: Aim | undefined, dt: number) {
    if (this.travel) {
      this.status = 'Shooting';
      return;
    }
    const k = this.index(FEED, (i) => this.kind(i) === 'pollen', dt);
    if (!this.pockets.some((i) => this.kind(i) === 'pollen')) {
      this.status = this.held().length
        ? 'NECTAR is too big to shoot: place it in a FLOWER'
        : 'Nothing to shoot';
      return;
    }
    if (!aim) {
      this.status = typeof this.aim === 'string' ? this.aim : 'No HIVE to aim at';
      return;
    }
    const { sim } = this;
    const want = launchTicks(aim.speed);
    this.status = 'Aiming';
    if (
      k === undefined ||
      Math.abs(this.joints.turret! - aim.turret) > 0.02 ||
      Math.abs(this.joints.hood! - aim.hood) > 0.01 ||
      Math.abs(sim.getVelocity('launcher') - want) > 0.015 * want
    )
      return;
    if (sim.robotSpeed() > 0.1) {
      this.status = 'Stop to shoot';
      return;
    }
    const piece = this.pockets[k]!;
    this.pockets[k] = undefined;
    // up between the feed rollers, then round the flywheel under the hood
    const end = HOOD.end + this.joints.hood!;
    const around = [0, 0.25, 0.5, 0.75, 1].map((f) => this.onFlywheel(f * end));
    this.send(
      piece,
      [this.pocketAt(k, sim.pieces[piece]!.r), ...around],
      () => sim.rollerSpeed('feedRear') * 0.024,
      () => {
        const v = sim.rollerSpeed('flywheel') * FLYWHEEL * EXIT;
        const q = HOOD.end + this.joints.hood!;
        const at = this.onFlywheel(q);
        const flat = v * Math.sin(q);
        const turret = this.joints.turret!;
        const out: V3 = [flat * Math.cos(turret), flat * Math.sin(turret), v * Math.cos(q)];
        sim.release(piece, this.world(at), this.velocity(at, out), true);
        sim.slowRoller('flywheel', PIECE.mass.pollen * v * FLYWHEEL);
      },
    );
  }

  private place(dt: number) {
    const { sim } = this;
    const { x, y, heading } = sim.pose();
    const [fx, fy] = [...FLOWERS].sort(
      (a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y),
    )[0]!;
    const down = () => {
      if (this.move('cradle', 0, dt)) this.lift(0, dt);
    };
    if (!this.held().length) {
      this.status = 'Nothing to place';
      return down();
    }
    if (Math.hypot(fx - x, fy - y) > 0.9) {
      this.status = 'Drive up to a FLOWER first';
      return down();
    }
    const full = sim.pieces.some((_, i) => {
      const [px, py, pz] = sim.piecePosition(i);
      return Math.hypot(px - fx, py - fy) < 0.06 && pz > FULL;
    });
    if (full && !this.travel) {
      this.status = 'This FLOWER is full';
      return down();
    }

    // Back the cradle over the FLOWER: square to its wall first, then straight in.
    // n points out of the wall; the robot's front has to face that way
    const [nx, ny] = Math.abs(fx) > Math.abs(fy) ? [-Math.sign(fx), 0] : [0, -Math.sign(fy)];
    const turn = wrap(Math.atan2(ny, nx) - heading);
    const [ox, oy] = [x - fx, y - fy];
    const aside = oy * nx - ox * ny + CRADLE.y; // how far left of the FLOWER the cradle is
    const square = Math.abs(turn) < 0.05 && Math.abs(aside) < 0.02;
    const far = ox * nx + oy * ny - PLACE_AT - (square ? 0 : 0.14); // room to turn next to the wall
    const [ahead, left] = [-clamp(4 * far, 0.35), -clamp(4 * aside, 0.4)];
    // those are along the wall's directions; turn them into the robot's
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    this.drive = {
      forward: ahead * c - left * s,
      left: ahead * s + left * c,
      turn: clamp(2.5 * turn, 0.4),
    };
    const lined = square && Math.abs(turn) < 0.02 && Math.abs(aside) < 0.004 && Math.abs(far) < 0.004;
    this.status = 'Lining up with the FLOWER';

    if (this.travel) {
      this.status = 'Placing';
      return;
    }
    if (this.cradle === undefined) {
      const tipped = this.joints.cradle! > 0;
      down();
      if (tipped || this.joints.lift1! > 0) return;
      // NECTAR first: only NECTAR makes a FLOWER count
      const nectar = this.pockets.some((i) => this.kind(i) === 'nectar');
      const k = this.index(GATE, (i) => (nectar ? this.kind(i) === 'nectar' : i !== undefined), dt);
      if (k === undefined || !this.move('gate', Infinity, dt)) return;
      const piece = this.pockets[k]!;
      const r = sim.pieces[piece]!.r;
      this.pockets[k] = undefined;
      this.send(
        piece,
        [this.pocketAt(k, r), [-0.02, CRADLE.y, STAR.floor + r], this.cradleAt(r)],
        () => 0.4,
        () => (this.cradle = piece),
      );
      return;
    }
    if (!lined && this.joints.cradle === 0) {
      this.lift(0, dt);
      return;
    }
    this.status = 'Placing';
    if (!this.lift(Infinity, dt) || !this.move('cradle', Infinity, dt)) return;
    const piece = this.cradle;
    const r = sim.pieces[piece]!.r;
    this.cradle = undefined;
    // down the cradle's back wall and off its lip
    const lip = this.tipped(CRADLE.back - r, CRADLE.lip);
    const away = this.joints.cradle!;
    this.send(
      piece,
      [this.cradleAt(r), lip],
      () => 0.25,
      () =>
        sim.release(
          piece,
          this.world(lip),
          this.velocity(lip, [-0.3 * Math.sin(away), 0, 0.3 * Math.cos(away)]),
        ),
    );
  }

  // ---- where balls are, body frame

  private pocketAt(k: number, r: number): V3 {
    const a = this.joints.carousel! + k * QUARTER;
    return [STAR.x + STAR.radius * Math.cos(a), STAR.radius * Math.sin(a), STAR.floor + r];
  }

  /** A point `back` behind and `up` above the cradle's hinge, after the lift and the tip. */
  private tipped(back: number, up: number): V3 {
    const hinge = this.sim.robot.joints.find((j) => j.id === 'cradle')!.origin;
    const [c, s] = [Math.cos(this.joints.cradle!), Math.sin(this.joints.cradle!)];
    const raised = LIFTS.reduce((sum, id) => sum + this.joints[id]!, 0);
    return [hinge[0] - (back * c + up * s), CRADLE.y, hinge[2] + raised - back * s + up * c];
  }

  private cradleAt(r: number): V3 {
    const hinge = this.sim.robot.joints.find((j) => j.id === 'cradle')!.origin;
    return this.tipped(hinge[0] - CRADLE.x, CRADLE.floor + r - hinge[2]);
  }

  /** A ball `q` rad round the flywheel from the back, toward the top. */
  private onFlywheel(q: number): V3 {
    const { joints } = this.sim.robot;
    const wheel = joints.find((j) => j.id === 'hood')!.origin;
    const axis = joints.find((j) => j.id === 'turret')!.origin;
    const ahead = wheel[0] - axis[0] - HOOD.radius * Math.cos(q);
    const turret = this.joints.turret!;
    return [
      axis[0] + ahead * Math.cos(turret),
      axis[1] + ahead * Math.sin(turret),
      wheel[2] + HOOD.radius * Math.sin(q),
    ];
  }

  private carry() {
    this.pockets.forEach((i, k) => {
      if (i !== undefined) this.sim.carry(i, this.world(this.pocketAt(k, this.sim.pieces[i]!.r)));
    });
    if (this.cradle !== undefined)
      this.sim.carry(this.cradle, this.world(this.cradleAt(this.sim.pieces[this.cradle]!.r)));
  }

  // ---- aiming

  /** The shot into the red HIVE's up CELL from here, or what the driver has to change to get one. */
  private solve(): Aim | string {
    const axis = this.sim.robot.joints.find((j) => j.id === 'turret')!.origin;
    const cell = this.openCell(this.world(axis));
    if (typeof cell === 'string') return cell;
    const [dx, dy] = cell;
    const turret = wrap(Math.atan2(dy, dx) - this.sim.pose().heading);
    if (Math.abs(turret) > this.limits.turret![1]) return 'Turn toward your HIVE';
    const wheel = this.sim.robot.joints.find((j) => j.id === 'hood')!.origin;
    const reach = (hood: number) => {
      const q = HOOD.end + hood;
      return {
        d: Math.hypot(dx, dy) - (wheel[0] - axis[0] - HOOD.radius * Math.cos(q)),
        h: MOUTH_OF_CELL.z - wheel[2] - HOOD.radius * Math.sin(q),
      };
    };
    // come down into the mouth square to it (30° below level) if the hood allows
    const flat = reach(0);
    const slope = (2 * flat.h) / flat.d + Math.tan(Math.PI / 6);
    const [lo, hi] = this.limits.hood!;
    const hood = Math.min(Math.max(Math.PI / 2 - Math.atan(slope) - HOOD.end, lo), hi);
    const { d, h } = reach(hood);
    // from closer the ball is still climbing steeply and hits the CELL's outer lip from below
    if ((2 * h) / d - 1 / Math.tan(HOOD.end + hood) > 0.7) return 'Back away from your HIVE';
    const speed = shotSpeed(d, h, 1 / Math.tan(HOOD.end + hood));
    return speed === undefined ? 'Too far from your HIVE' : { turret, hood, speed };
  }
}
