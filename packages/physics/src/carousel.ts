// Concept Bot 1's ball path: intake → four-pocket carousel → feed rollers → turret flywheel, or carousel → gate →
// cradle, which a four-stage lift raises and tips over a FLOWER. Joints and rollers come from robot.json (CAD).
// shortcut: a ball inside the robot follows the CAD's path at the speed of whatever drives it, with no contacts, so it
// can never jam or slip; give it soft contacts (softShell.ts) when jams matter. Outside the robot it is a normal ball.
import { findServo } from '@bossingyourbot/parts-library';
import type { Vec3 } from '@bossingyourbot/protocol';
import type { DriveCommand } from './drive.js';
import { HIVE, hivePivot } from './hive.js';
import type { V3 } from './rollers.js';
import { AIR, FLOWERS, GRAVITY, PIECE, rotate, type DriveSim, type VelocityPidf } from './sim.js';

/** What the driver asks for. */
export interface CarouselCommand {
  /** 1 takes balls in, -1 puts them back out of the front. */
  intake: number;
  /** Hold to shoot at the HIVE. */
  shoot: boolean;
  /** Hold to place in the nearest FLOWER. */
  place: boolean;
}

export interface CarouselState {
  /** Balls on the robot, and how many of them are NECTAR. */
  held: number;
  nectar: number;
  /** What it is doing, or what the driver has to change; empty when idle. */
  status: string;
  /** Flywheel speed the present shot needs, encoder ticks/s. */
  target: number;
}

const SLOTS = 4; // also the most a robot may hold (G407)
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
/** UNVERIFIED: a ball rolling between a wheel and a fixed hood leaves at half the wheel's surface speed. */
const EXIT = 0.5;
/** Servo joint speeds, rad/s: the servo's own times the CAD's gears. */
const SERVO = findServo('gobilda-2000-0025-0002').freeSpeed.value;
const SPEED: Record<string, number> = {
  carousel: SERVO,
  gate: SERVO * (12 / 121),
  turret: SERVO * (24 / 104),
  hood: SERVO * (12.5 / 71.5),
  cradle: SERVO,
};
/** Each lift stage, m/s: the 312 RPM motor on a 12 mm spool at 80% of its free speed (UNVERIFIED under load). */
const LIFT_SPEED = 0.8 * 32.67 * 0.012;
const LIFTS = ['lift1', 'lift2', 'lift3', 'lift4'];
/** F holds the 6000 RPM motor's speed on its own (2800 ticks/s at full power); P as in goBILDA's example. */
const PIDF: VelocityPidf = { p: 40, i: 0, d: 0, f: 32767 / 2800 };
const TICKS = 28 / (2 * Math.PI);

/** Middle of an up CELL's mouth: out from the pivot and height, m (field CAD). */
const MOUTH_OF_CELL = { out: 0.41, z: 1.5 };
/** Robot centre to FLOWER axis when the cradle tips over it, m. Tuned in the sim: carousel.test.ts. */
const PLACE_AT = 0.328;
/** A FLOWER with a ball centred above this is full, m. */
const FULL = 0.46;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, most: number) => Math.min(Math.max(v, -most), most);

/** Speed (m/s) that carries a POLLEN `d` m out and `h` m up when it leaves at slope `tan`, with air drag. */
export function shotSpeed(d: number, h: number, tan: number): number | undefined {
  const drag = (0.5 * AIR * PIECE.drag * Math.PI * 0.0355 ** 2) / PIECE.mass.pollen;
  const cos = 1 / Math.hypot(1, tan);
  const heightAt = (v: number) => {
    let [x, z, vx, vz] = [0, 0, v * cos, v * cos * tan];
    const dt = 1 / 240;
    while (x < d) {
      if (z < -2) return -Infinity;
      const k = 1 - drag * Math.hypot(vx, vz) * dt;
      [vx, vz] = [vx * k, vz * k - GRAVITY * dt];
      const part = Math.min((d - x) / (vx * dt), 1);
      [x, z] = [part < 1 ? d : x + vx * dt, z + vz * dt * part];
    }
    return z;
  };
  let [lo, hi] = [2, 12];
  if (heightAt(hi) < h) return undefined;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (heightAt(mid) < h) lo = mid;
    else hi = mid;
  }
  return hi;
}

interface Travel {
  piece: number;
  path: V3[];
  /** distance covered, m */
  s: number;
  speed: () => number;
  done: () => void;
}
interface Aim {
  turret: number;
  hood: number;
  speed: number;
}

export class Carousel {
  private pockets: (number | undefined)[] = [];
  private cradle?: number;
  private travel?: Travel;
  private aim?: Aim | string;
  private steps = 0;
  private status = '';
  readonly joints: Record<string, number> = {};
  /** The robot steers itself with this while it lines up with a FLOWER. */
  drive?: DriveCommand;
  private readonly limits: Record<string, readonly [number, number]>;
  private readonly hive?: { index: number; pivot: V3; side: 1 | -1 };

  constructor(private readonly sim: DriveSim) {
    this.limits = Object.fromEntries(sim.robot.joints.map((j) => [j.id, j.limits!.value]));
    // the app always plays red
    const index = sim.hiveMeshes.findIndex((m) => /Red/.test(m.name));
    if (index >= 0) this.hive = { index, ...hivePivot(sim.hiveMeshes[index]!.positions) };
    this.reset();
  }

  /** Everything home, with the pre-loads in the pockets. */
  reset() {
    for (const id of Object.keys(this.limits)) this.joints[id] = 0;
    this.pockets = Array.from({ length: SLOTS }, () => undefined);
    this.cradle = this.travel = this.aim = this.drive = undefined;
    let k = 0;
    this.sim.pieces.forEach((p, i) => {
      if (!p.onRobot || k >= SLOTS) return;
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
      status: this.status,
      target: typeof this.aim === 'object' ? this.ticks(this.aim) : 0,
    };
  }

  private held() {
    return [...this.pockets, this.cradle, this.travel?.piece].filter((i) => i !== undefined);
  }

  private ticks(aim: Aim) {
    return (aim.speed / EXIT / 0.048) * TICKS;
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
    if (shooting && aim) sim.setVelocity('launcher', this.ticks(aim), PIDF);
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

  /** Moves a joint toward `to` at its own speed; true once it is there. */
  private move(id: string, to: number, dt: number, speed = SPEED[id]!) {
    const [lo, hi] = this.limits[id]!;
    const goal = Math.min(Math.max(to, lo), hi);
    const q = this.joints[id]!;
    this.joints[id] = Math.abs(goal - q) <= speed * dt ? goal : q + Math.sign(goal - q) * speed * dt;
    return this.joints[id] === goal;
  }

  private lift(to: number, dt: number) {
    return LIFTS.map((id) => this.move(id, to, dt, LIFT_SPEED)).every(Boolean);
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
    const front = this.front();
    const speed = () => Math.abs(sim.rollerSpeed('intakeLower')) * 0.024;
    if (power < 0) {
      const k = this.index(FRONT, (i) => i !== undefined, dt);
      if (k === undefined || speed() < 0.1) return;
      const piece = this.pockets[k]!;
      const r = sim.pieces[piece]!.r;
      const out: V3 = [front + r + 0.01, 0, r + 0.002];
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
    if (this.held().length >= SLOTS) {
      if (power > 0) this.status = 'Full: 4 balls is the limit';
      return;
    }
    const k = this.index(FRONT, (i) => i === undefined, dt);
    if (power <= 0 || k === undefined || speed() < 0.1) return;
    const piece = sim.pieces.findIndex((p, i) => {
      // G408: leave the other alliance's NECTAR alone
      if (p.color === 'blue' || !sim.isLoose(i)) return false;
      const [x, y, z] = sim.toBody(sim.piecePosition(i));
      return x > front && x < front + p.r + 0.012 && Math.abs(y) < MOUTH && z < p.r + 0.02;
    });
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
    const want = this.ticks(aim);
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
        const v = sim.rollerSpeed('flywheel') * 0.048 * EXIT;
        const q = HOOD.end + this.joints.hood!;
        const at = this.onFlywheel(q);
        const flat = v * Math.sin(q);
        const turret = this.joints.turret!;
        const out: V3 = [flat * Math.cos(turret), flat * Math.sin(turret), v * Math.cos(q)];
        sim.release(piece, this.world(at), this.velocity(at, out), true);
        sim.slowRoller('flywheel', PIECE.mass.pollen * v * 0.048);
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

  private front() {
    const { center, halfExtents } = this.sim.robot.collider;
    return center[0] + halfExtents[0];
  }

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

  private world(p: Vec3): V3 {
    return this.sim.toWorld(p);
  }

  /** World velocity of something moving at `v` (body frame) relative to the robot at `p`. */
  private velocity(p: Vec3, v: Vec3): V3 {
    const { linear, spin, turn } = this.sim.motion();
    const [a, b] = [rotate(turn, v), rotate(turn, p)];
    return [linear[0] + a[0] - spin * b[1], linear[1] + a[1] + spin * b[0], a[2]];
  }

  private send(piece: number, path: V3[], speed: () => number, done: () => void) {
    this.travel = { piece, path, s: 0, speed, done };
  }

  private advance(dt: number) {
    const t = this.travel;
    if (!t) return;
    t.s += Math.max(t.speed(), 0) * dt;
    let left = t.s;
    for (let i = 1; i < t.path.length; i++) {
      const [a, b] = [t.path[i - 1]!, t.path[i]!];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (left < long) {
        const f = left / long;
        this.sim.carry(t.piece, this.world(a.map((v, j) => v + (b[j]! - v) * f) as V3));
        return;
      }
      left -= long;
    }
    this.travel = undefined;
    t.done();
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
    if (!this.hive) return 'No HIVE to aim at';
    const { index, pivot, side } = this.hive;
    const turned = Math.abs(this.sim.hiveAngle(index));
    if (turned > 0.1 && turned < 2 * HIVE.rest - 0.1) return 'Waiting for the HIVE to settle';
    const up = turned > HIVE.rest ? -side : side;
    const { y, heading } = this.sim.pose();
    const axis = this.sim.robot.joints.find((j) => j.id === 'turret')!.origin;
    const [ax, ay] = this.world(axis);
    const [dx, dy] = [pivot[0] - ax, up * MOUTH_OF_CELL.out - ay];
    // the CELL only opens outward, so the shot has to come from that side and not along it
    if (up * y < 0.6 || Math.abs(dx) > 1.6 * Math.abs(dy)) return 'Drive round to the open side of your HIVE';
    const turret = wrap(Math.atan2(dy, dx) - heading);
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
