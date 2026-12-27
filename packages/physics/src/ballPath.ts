// What the concept bots share: a ball inside one follows its CAD's path, and the robot aims at the HIVE itself.
// shortcut: a ball inside the robot follows the CAD's path at the speed of whatever drives it, with no contacts, so it
// can never jam or slip; give it soft contacts (softShell.ts) when jams matter. Outside the robot it is a normal ball.
import { findServo } from '@bossingyourbot/parts-library';
import type { Vec3 } from '@bossingyourbot/protocol';
import type { DriveCommand } from './drive.js';
import { HIVE, hivePivot } from './hive.js';
import type { V3 } from './rollers.js';
import {
  AIR,
  FLOWERS,
  GRAVITY,
  PIECE,
  rotate,
  type DriveSim,
  type PieceDef,
  type VelocityPidf,
} from './sim.js';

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
  /** Whether this robot can place in a FLOWER. */
  places: boolean;
  /** It has its back to the HIVE to shoot, so the chase camera has to look the other way. */
  backwards: boolean;
  /** What it is doing, or what the driver has to change; empty when idle. */
  status: string;
  /** Flywheel speed the present shot needs, encoder ticks/s. */
  target: number;
}

/** The most balls a robot may hold (G407). */
export const MOST = 4;
/** UNVERIFIED: a ball rolling between a wheel and a fixed hood leaves at half the wheel's surface speed. */
export const EXIT = 0.5;
export const SERVO = findServo('gobilda-2000-0025-0002').freeSpeed.value;
/** F holds the 6000 RPM motor's speed on its own (2800 ticks/s at full power); P as in goBILDA's example. */
export const PIDF: VelocityPidf = { p: 40, i: 0, d: 0, f: 32767 / 2800 };
/** Flywheel tread radius, m, and the encoder ticks per radian of the motor that drives it 1:1. */
export const FLYWHEEL = 0.048;
const TICKS = 28 / (2 * Math.PI);
/** Encoder speed (ticks/s) at which the flywheel throws a ball at `speed` m/s. */
export const launchTicks = (speed: number) => (speed / EXIT / FLYWHEEL) * TICKS;

/** Middle of an up CELL's mouth: out from the pivot and height, m (field CAD). */
export const MOUTH_OF_CELL = { out: 0.41, z: 1.5 };

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const clamp = (v: number, most: number) => Math.min(Math.max(v, -most), most);

/** Speed (m/s), and the time in the air (s), that carries a ball `d` m out and `h` m up when it leaves at slope `tan`, with air drag. */
export function shot(
  d: number,
  h: number,
  tan: number,
  { kind, r }: Pick<PieceDef, 'kind' | 'r'> = { kind: 'pollen', r: 0.0355 },
): { speed: number; time: number } | undefined {
  const drag = (0.5 * AIR * PIECE.drag * Math.PI * r ** 2) / PIECE.mass[kind];
  const cos = 1 / Math.hypot(1, tan);
  let time = 0;
  const heightAt = (v: number) => {
    let [x, z, vx, vz] = [0, 0, v * cos, v * cos * tan];
    time = 0;
    const dt = 1 / 240;
    while (x < d) {
      if (z < -2) return -Infinity;
      const k = 1 - drag * Math.hypot(vx, vz) * dt;
      [vx, vz] = [vx * k, vz * k - GRAVITY * dt];
      const part = Math.min((d - x) / (vx * dt), 1);
      [x, z] = [part < 1 ? d : x + vx * dt, z + vz * dt * part];
      time += dt * part;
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
  return { speed: hi, time };
}

export const shotSpeed = (...args: Parameters<typeof shot>) => shot(...args)?.speed;

/** A FLOWER with a ball centred above this is full, m. */
const FULL = 0.46;

interface Travel {
  piece: number;
  path: V3[];
  /** distance covered, m */
  s: number;
  speed: () => number;
  done: () => void;
}

export abstract class BallPath {
  protected travel?: Travel;
  protected status = '';
  readonly joints: Record<string, number> = {};
  /** The robot steers itself with this while it lines something up. */
  drive?: DriveCommand;
  /** Only its turning, -1..1, while the driver keeps the rest. */
  turn?: number;
  protected readonly limits: Record<string, readonly [number, number]>;
  private readonly hive?: { index: number; pivot: V3; side: 1 | -1 };

  /** `speeds`: how fast each joint moves, rad/s or m/s. */
  constructor(
    protected readonly sim: DriveSim,
    private readonly speeds: Record<string, number>,
  ) {
    this.limits = Object.fromEntries(sim.robot.joints.map((j) => [j.id, j.limits!.value]));
    // the app always plays red
    const index = sim.hiveMeshes.findIndex((m) => /Red/.test(m.name));
    if (index >= 0) this.hive = { index, ...hivePivot(sim.hiveMeshes[index]!.positions) };
  }

  /** Everything home, with the pre-loads on board. */
  abstract reset(): void;
  abstract state(): CarouselState;
  /** One physics step. Returns the powers of its motors. `cmd` is undefined while the robot is disabled. */
  abstract step(cmd: CarouselCommand | undefined, dt: number): Record<string, number>;

  /** Moves a joint toward `to` at its own speed; true once it is there. */
  protected move(id: string, to: number, dt: number) {
    const [lo, hi] = this.limits[id]!;
    const goal = Math.min(Math.max(to, lo), hi);
    const q = this.joints[id]!;
    const most = this.speeds[id]! * dt;
    this.joints[id] = Math.abs(goal - q) <= most ? goal : q + Math.sign(goal - q) * most;
    return this.joints[id] === goal;
  }

  /** x of the robot's front, body frame. */
  protected front() {
    const { center, halfExtents } = this.sim.robot.collider;
    return center[0] + halfExtents[0];
  }

  /** x of the robot's back, body frame. */
  protected back() {
    const { center, halfExtents } = this.sim.robot.collider;
    return center[0] - halfExtents[0];
  }

  /** A ball an intake can take now: against the robot's front (or its back), within `mouth` m of its middle. */
  protected atIntake(mouth: number, end: 1 | -1 = 1) {
    const { sim } = this;
    const front = end > 0 ? this.front() : -this.back();
    return sim.pieces.findIndex((p, i) => {
      // G408: leave the other alliance's NECTAR alone
      if (p.color === 'blue' || !sim.isLoose(i)) return false;
      const [ahead, y, z] = sim.toBody(sim.piecePosition(i));
      const x = end * ahead;
      return x > front && x < front + p.r + 0.012 && Math.abs(y) < mouth && z < p.r + 0.02;
    });
  }

  /**
   * Steers the robot to the nearest FLOWER: square to its wall first, then straight in. `face`: which way the robot looks,
   * from pointing out of the wall. `aside`: how far left of the robot's centre, seen looking out of the wall, it lets the
   * ball go. `at`: robot centre to FLOWER then, m; `room`: how much further out it has to be to turn next to the wall.
   * Returns whether it is lined up, or undefined (with the reason in `status`) when there is no FLOWER to go to.
   */
  protected toFlower({ face, aside, at, room }: { face: number; aside: number; at: number; room: number }) {
    const { sim } = this;
    const { x, y, heading } = sim.pose();
    const [fx, fy] = [...FLOWERS].sort(
      (a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y),
    )[0]!;
    if (Math.hypot(fx - x, fy - y) > 0.9) {
      this.status = 'Drive up to a FLOWER first';
      return undefined;
    }
    const full = sim.pieces.some((_, i) => {
      if (!sim.isLoose(i)) return false; // the one it is about to drop
      const [px, py, pz] = sim.piecePosition(i);
      return Math.hypot(px - fx, py - fy) < 0.06 && pz > FULL;
    });
    if (full && !this.travel) {
      this.status = 'This FLOWER is full';
      return undefined;
    }
    // n points out of the wall
    const [nx, ny] = Math.abs(fx) > Math.abs(fy) ? [-Math.sign(fx), 0] : [0, -Math.sign(fy)];
    const wall = wrap(Math.atan2(ny, nx) - heading);
    const turn = wrap(wall + face);
    const [ox, oy] = [x - fx, y - fy];
    const left = oy * nx - ox * ny + aside; // how far left of the FLOWER the ball would come out
    const square = Math.abs(turn) < 0.05 && Math.abs(left) < 0.02;
    const far = ox * nx + oy * ny - at - (square ? 0 : room);
    const [go, slide] = [-clamp(4 * far, 0.35), -clamp(4 * left, 0.4)];
    // those are along the wall's directions; turn them into the robot's
    const [c, s] = [Math.cos(wall), Math.sin(wall)];
    this.drive = { forward: go * c - slide * s, left: go * s + slide * c, turn: clamp(2.5 * turn, 0.4) };
    this.status = 'Lining up with the FLOWER';
    return square && Math.abs(turn) < 0.02 && Math.abs(left) < 0.004 && Math.abs(far) < 0.004;
  }

  protected world(p: Vec3): V3 {
    return this.sim.toWorld(p);
  }

  /** World velocity of something moving at `v` (body frame) relative to the robot at `p`. */
  protected velocity(p: Vec3, v: Vec3): V3 {
    const { linear, spin, turn } = this.sim.motion();
    const [a, b] = [rotate(turn, v), rotate(turn, p)];
    return [linear[0] + a[0] - spin * b[1], linear[1] + a[1] + spin * b[0], a[2]];
  }

  protected send(piece: number, path: V3[], speed: () => number, done: () => void) {
    this.travel = { piece, path, s: 0, speed, done };
  }

  protected advance(dt: number) {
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

  /**
   * From `at` (world) to the middle of the red HIVE's up CELL, or what the driver has to change to get a shot.
   * `along`: how far to the side it may be, for each metre in front of the CELL.
   */
  protected openCell([ax, ay]: Vec3, along = 1.6): [number, number] | string {
    if (!this.hive) return 'No HIVE to aim at';
    const { index, pivot, side } = this.hive;
    const turned = Math.abs(this.sim.hiveAngle(index));
    if (turned > 0.1 && turned < 2 * HIVE.rest - 0.1) return 'Waiting for the HIVE to settle';
    const up = turned > HIVE.rest ? -side : side;
    const [dx, dy] = [pivot[0] - ax, up * MOUTH_OF_CELL.out - ay];
    // the CELL only opens outward, so the shot has to come from that side and not along it
    if (up * this.sim.pose().y < 0.6 || Math.abs(dx) > along * Math.abs(dy))
      return 'Drive round to the open side of your HIVE';
    return [dx, dy];
  }
}
