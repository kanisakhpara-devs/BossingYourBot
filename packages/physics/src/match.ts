// The BIOBUZZ referee: match periods, scoring and the human players' NECTAR, from manual TU12 §9-§11.
// Everything runs on sim time, so a slow computer plays the same match, only slower.
import { HIVE, hivePivot } from './hive.js';
import type { V3 } from './rollers.js';
import type { Robot } from '@bossingyourbot/protocol';
import { footprintAt, WALL_INNER, type DriveSim, type PieceDef, type Pose } from './sim.js';

export type Alliance = 'red' | 'blue';
export type Period = 'auto' | 'transition' | 'teleop' | 'settling' | 'final';

/** §10.4: 30 s AUTO, 8 s transition, 2:00 TELEOP. */
const AUTO = 30;
const TRANSITION = 8;
const TELEOP = 120;
/** G410, G426: the last minute opens the FLOWERS to NECTAR and lets every remaining NECTAR in. */
export const LAST_MINUTE = 60;
/** §10.5: the final assessment waits until everything rests; give up waiting after this long, s. */
const MAX_SETTLE = 10;
/** Table 10-2. */
export const POINTS = { leave: 3, park: 5, tip: 20, cell: 2, flowerBottom: 5, flowerOwned: 2, garden: 1 };
/** Table 10-3: TIPS for each POLLINATOR ranking point. */
export const POLLINATOR = [4, 7] as const;

export interface AllianceScore {
  /** Points per row of Table 10-2. */
  leave: number;
  autoPark: number;
  teleopPark: number;
  hiveTips: number;
  cell: number;
  flowerBottom: number;
  flowerOwned: number;
  garden: number;
  total: number;
  /** Number of TIPS, for the POLLINATOR ranking points. */
  tips: number;
}

export interface MatchState {
  period: Period;
  /** What the FIELD timer shows, s (Table 9-1: AUTO runs 2:30 to 2:00, then 0:08, then 2:00 to 0:00). */
  clock: number;
  /** The score if the match were assessed right now; fixed once the period is "final". */
  score: Record<Alliance, AllianceScore>;
}

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** Zones on the red side out to the perimeter, from the tape in the field CAD. Blue is the same turned 180°. */
const LOADING: Rect = { x0: -WALL_INNER, x1: -1.501, y0: 0.607, y1: 1.184 };
const GARDEN: Rect = { x0: -WALL_INNER, x1: -1.204, y0: -WALL_INNER, y1: -1.73 };
const side = (a: Alliance) => (a === 'red' ? 1 : -1);
const turned = (r: Rect, a: Alliance): Rect =>
  a === 'red' ? r : { x0: -r.x1, x1: -r.x0, y0: -r.y1, y1: -r.y0 };

/** FLOWER axes and scoring volume (between the middle and the top ring), from the field CAD. */
const FLOWERS = [
  [1.728, 0.594],
  [-0.594, 1.728],
  [-1.728, -0.594],
  [0.594, -1.728],
] as const;
const FLOWER = { radius: 0.06, z0: 0.13, z1: 0.51 };
/** Inside of a CELL with the HIVE level: distance out from the pivot and height above it, from the field CAD. */
const CELL = { u0: 0.24, u1: 0.55, w0: -0.08, w1: 0.335, halfWidth: 0.27 };
/** Where a human player sets NECTAR down, along the red LOADING ZONE. */
const DROPS = [0.68, 0.81, 0.94, 1.07].map((y) => [-1.65, y] as const);
const DROP_EVERY = 0.7; // s between two NECTAR from one human player (estimated)

const overlapsCircle = (r: Rect, x: number, y: number, radius: number) =>
  Math.hypot(x - Math.min(Math.max(x, r.x0), r.x1), y - Math.min(Math.max(y, r.y0), r.y1)) < radius;

/** Separating-axis test between a rotated rectangle (its corners in order) and an upright one. */
export function overlapsRect(corners: readonly (readonly [number, number])[], r: Rect): boolean {
  const rect = [
    [r.x0, r.y0],
    [r.x1, r.y0],
    [r.x1, r.y1],
    [r.x0, r.y1],
  ] as const;
  const edge = (i: number) =>
    [corners[i + 1]![0] - corners[i]![0], corners[i + 1]![1] - corners[i]![1]] as const;
  return [[1, 0] as const, [0, 1] as const, edge(0), edge(1)].every(([ax, ay]) => {
    const on = (ps: readonly (readonly [number, number])[]) => ps.map(([x, y]) => x * ax + y * ay);
    const [a, b] = [on(corners), on(rect)];
    return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a);
  });
}

/** The HIVE stand's bars below robot height, from the field CAD. */
const STAND: Rect[] = [
  { x0: -0.65, x1: -0.56, y0: -0.5, y1: 0.5 },
  { x0: 0.56, x1: 0.65, y0: -0.5, y1: 0.5 },
  { x0: -0.65, x1: 0.65, y0: 0.4, y1: 0.45 },
  { x0: -0.65, x1: 0.65, y0: -0.45, y1: -0.4 },
];

/** What the robot would be standing inside at a pose; the physics would fling it out. Empty when it fits. */
export function overlapProblems(collider: Robot['collider'], pose: Pose, pieces: PieceDef[] = []): string[] {
  const corners = footprintAt(collider, pose);
  const problems: string[] = [];
  const base = 0.09; // half the width of a FLOWER's base, from the field CAD
  if (
    FLOWERS.some(([x, y]) =>
      overlapsRect(corners, { x0: x - base, x1: x + base, y0: y - base, y1: y + base }),
    )
  )
    problems.push('Move clear of the FLOWER.');
  if (STAND.some((r) => overlapsRect(corners, r))) problems.push('Move clear of the HIVE stand.');
  const [c, s] = [Math.cos(pose.heading), Math.sin(pose.heading)];
  const { center, halfExtents: h } = collider;
  const box = { x0: center[0] - h[0], x1: center[0] + h[0], y0: center[1] - h[1], y1: center[1] + h[1] };
  const loose = pieces.filter(
    (p) =>
      !p.stock &&
      !p.onRobot &&
      p.p[2] < 2 * h[2] &&
      !FLOWERS.some(([x, y]) => Math.hypot(p.p[0] - x, p.p[1] - y) < base),
  );
  const onBall = loose.some(({ p, r }) => {
    const [dx, dy] = [p[0] - pose.x, p[1] - pose.y];
    return overlapsCircle(box, c * dx + s * dy, -s * dx + c * dy, r);
  });
  if (onBall) problems.push('Move clear of the POLLEN.');
  return problems;
}

/** Gap to the wall that still counts as touching it, m. */
const TOUCH = 0.01;

/**
 * What stops a robot from starting a match here (G304), for a driver to read; empty when the start is legal. The other
 * G304 conditions always hold in BossingYourBot: 4 pre-loads on the robot, standing still, in its starting configuration.
 */
export function startProblems(
  collider: Robot['collider'],
  pose: Pose,
  a: Alliance,
  pieces?: PieceDef[],
): string[] {
  const corners = footprintAt(collider, pose);
  const reach = Math.max(...corners.flat().map(Math.abs));
  const hits = (r: Rect) => overlapsRect(corners, r);
  const problems: string[] = [];
  if (reach > WALL_INNER) problems.push('Keep the whole robot inside the field.');
  else if (reach < WALL_INNER - TOUCH) problems.push('The robot must touch the field wall.');
  if (corners.some(([x]) => x * side(a) > 0)) problems.push(`Keep the whole robot on the ${a} side.`);
  if (hits(turned(LOADING, a)) || hits(turned(LOADING, a === 'red' ? 'blue' : 'red')))
    problems.push('Move out of the LOADING ZONE.');
  return [...problems, ...overlapProblems(collider, pose, pieces)];
}

/** Keeps the robot inside the walls, and pulls it against a wall it is close to. */
export function snapToWall(collider: Robot['collider'], pose: Pose, within = 0.08): Pose {
  const corners = footprintAt(collider, pose);
  const edge = WALL_INNER - 0.003;
  const shift = (k: 0 | 1) => {
    const high = edge - Math.max(...corners.map((c) => c[k]));
    const low = -edge - Math.min(...corners.map((c) => c[k]));
    return high < within ? high : low > -within ? low : 0;
  };
  return { ...pose, x: pose.x + shift(0), y: pose.y + shift(1) };
}

/** Turns the robot on the spot; one that touches a wall keeps touching it, although its outline changes. */
export function turnAtWall(collider: Robot['collider'], pose: Pose, by: number): Pose {
  const touching = Math.max(...footprintAt(collider, pose).flat().map(Math.abs)) > WALL_INNER - TOUCH;
  // 0.2 m covers the difference between a robot's side and its diagonal
  return snapToWall(collider, { ...pose, heading: pose.heading + by }, touching ? 0.2 : undefined);
}

/** Period and FIELD timer at t seconds into the match (up to the end of TELEOP). */
export function matchClock(t: number): { period: Period; clock: number } {
  if (t < AUTO) return { period: 'auto', clock: TELEOP + AUTO - t };
  if (t < AUTO + TRANSITION) return { period: 'transition', clock: AUTO + TRANSITION - t };
  const left = AUTO + TRANSITION + TELEOP - t;
  return left > 0 ? { period: 'teleop', clock: left } : { period: 'settling', clock: 0 };
}

interface Hive {
  alliance: Alliance;
  pivot: V3;
  side: 1 | -1;
  /** The CELL that was down at the start is up now. */
  tipped: boolean;
}

/** One match, from the moment it is created. Call update() after every physics step. */
export class Match {
  private readonly t0: number;
  private readonly hives: Hive[];
  private readonly tips = { red: 0, blue: 0 };
  /** Human players' NECTAR still outside the field (piece indices), and when each last set one down. */
  private readonly stock: Record<Alliance, number[]>;
  private readonly stocked: Record<Alliance, number>;
  private readonly lastDrop = { red: -Infinity, blue: -Infinity };
  private leave = false;
  private autoPark = false;
  private teleopPark = false;
  private steps = 0;
  private current: MatchState;

  constructor(
    private readonly sim: DriveSim,
    readonly alliance: Alliance,
  ) {
    this.t0 = sim.t;
    this.hives = sim.hiveMeshes.map((m) => ({
      alliance: /Red/.test(m.name) ? 'red' : 'blue',
      ...hivePivot(m.positions),
      tipped: false,
    }));
    const outside = (a: Alliance) => sim.pieces.flatMap((p, i) => (p.stock && p.color === a ? [i] : []));
    this.stock = { red: outside('red'), blue: outside('blue') };
    this.stocked = { red: this.stock.red.length, blue: this.stock.blue.length };
    this.current = this.assess('auto', AUTO + TELEOP);
  }

  state(): MatchState {
    return this.current;
  }

  /** G403, G404: robots may only be driven in AUTO and TELEOP. */
  get robotEnabled(): boolean {
    return this.current.period === 'auto' || this.current.period === 'teleop';
  }

  update() {
    // 60 Hz is plenty for a referee
    if (this.current.period === 'final' || this.steps++ % 4) return;
    const t = this.sim.t - this.t0;
    const { clock, period: scheduled } = matchClock(t);
    const settled =
      scheduled === 'settling' && (this.atRest() || t > AUTO + TRANSITION + TELEOP + MAX_SETTLE);
    const period = settled ? 'final' : scheduled;

    this.watchHives();
    const robot = this.sim.footprint();
    if (period === 'auto') {
      // LEAVE and AUTO PARK count as they stand when AUTO ends
      this.leave = robot.every(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < WALL_INNER - TOUCH);
      this.autoPark = overlapsRect(robot, turned(LOADING, this.alliance));
    } else if (period !== 'transition') {
      this.teleopPark = overlapsRect(robot, turned(LOADING, this.alliance));
    }
    if (period !== 'settling' && period !== 'final') {
      for (const a of ['red', 'blue'] as const)
        this.humanPlayer(a, period === 'teleop' && clock <= LAST_MINUTE);
    }
    this.current = this.assess(period, clock);
  }

  /** §10.5.1: a TIP is complete when the HIVE reaches its other damper. */
  private watchHives() {
    const near = (3 * Math.PI) / 180;
    this.hives.forEach((h, i) => {
      const turnedBy = Math.abs(this.sim.hiveAngle(i));
      const there = h.tipped ? turnedBy < near : turnedBy > 2 * HIVE.rest - near;
      if (!there) return;
      h.tipped = !h.tipped;
      this.tips[h.alliance]++;
    });
  }

  /** G426, G427: one NECTAR per TIP, all of them in the last minute, set down on free tiles in the LOADING ZONE. */
  private humanPlayer(a: Alliance, lastMinute: boolean) {
    const entered = this.stocked[a] - this.stock[a].length;
    const next = this.stock[a][0];
    if (next === undefined || (!lastMinute && entered >= this.tips[a])) return;
    if (this.sim.t - this.lastDrop[a] < DROP_EVERY) return;
    const r = this.sim.pieces[next]!.r;
    const robot = this.sim.footprint();
    const spot = DROPS.map(([x, y]) => [x * side(a), y * side(a)] as const).find(
      ([x, y]) =>
        !overlapsRect(robot, { x0: x - r, x1: x + r, y0: y - r, y1: y + r }) &&
        this.sim.pieces.every((p, i) => {
          const [px, py, pz] = this.sim.piecePosition(i);
          return pz > 0.5 || Math.hypot(px - x, py - y) > r + p.r;
        }),
    );
    if (!spot) return; // the zone is full: wait for the robot or the balls to move
    this.stock[a].shift();
    this.lastDrop[a] = this.sim.t;
    this.sim.enterPiece(next, [spot[0], spot[1], r + 0.08]);
  }

  /** Pieces that count: on the field, not waiting with a human player and not shot over the wall. */
  private inPlay() {
    const waiting = new Set([...this.stock.red, ...this.stock.blue]);
    return this.sim.pieces.flatMap((def, i) => {
      if (waiting.has(i)) return [];
      const [x, y, z] = this.sim.piecePosition(i);
      return Math.abs(x) < WALL_INNER && Math.abs(y) < WALL_INNER && z > 0 ? [{ def, i, x, y, z }] : [];
    });
  }

  private atRest() {
    return this.sim.robotSpeed() < 0.02 && this.inPlay().every((p) => this.sim.pieceSpeed(p.i) < 0.05);
  }

  private assess(period: Period, clock: number): MatchState {
    const pieces = this.inPlay();
    const score = {} as Record<Alliance, AllianceScore>;
    for (const a of ['red', 'blue'] as const) {
      const mine = a === this.alliance;
      const garden = turned(GARDEN, a);
      score[a] = {
        leave: mine && this.leave ? POINTS.leave : 0,
        autoPark: mine && this.autoPark ? POINTS.park : 0,
        teleopPark: mine && this.teleopPark ? POINTS.park : 0,
        hiveTips: this.tips[a] * POINTS.tip,
        cell: 0,
        flowerBottom: 0,
        flowerOwned: 0,
        garden: pieces.filter((p) => overlapsCircle(garden, p.x, p.y, p.def.r)).length * POINTS.garden,
        total: 0,
        tips: this.tips[a],
      };
    }
    this.hives.forEach((h, i) => {
      // the HIVE turned back to level: u out toward the CELL that is up now, w above the pivot
      const lean = h.side * HIVE.rest + this.sim.hiveAngle(i);
      const up = h.tipped ? -h.side : h.side;
      score[h.alliance].cell +=
        POINTS.cell *
        pieces.filter((p) => {
          const [y, z] = [p.y - h.pivot[1], p.z - h.pivot[2]];
          const u = up * (y * Math.cos(lean) + z * Math.sin(lean));
          const w = -y * Math.sin(lean) + z * Math.cos(lean);
          const x = Math.abs(p.x - h.pivot[0]);
          return u > CELL.u0 && u < CELL.u1 && w > CELL.w0 && w < CELL.w1 && x < CELL.halfWidth;
        }).length;
    });
    for (const [fx, fy] of FLOWERS) {
      const inside = pieces.filter(
        (p) =>
          Math.hypot(p.x - fx, p.y - fy) < FLOWER.radius &&
          p.z + p.def.r > FLOWER.z0 &&
          p.z - p.def.r < FLOWER.z1,
      );
      const nectar = inside.filter((p) => p.def.kind === 'nectar').sort((p, q) => p.z - q.z);
      const [bottom, top] = [nectar[0], nectar.at(-1)];
      if (!bottom || !top) continue;
      score[bottom.def.color as Alliance].flowerBottom += POINTS.flowerBottom;
      score[top.def.color as Alliance].flowerOwned += inside.length * POINTS.flowerOwned;
    }
    for (const s of Object.values(score))
      s.total =
        s.leave + s.autoPark + s.teleopPark + s.hiveTips + s.cell + s.flowerBottom + s.flowerOwned + s.garden;
    return { period, clock, score };
  }
}
