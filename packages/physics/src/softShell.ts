// Soft-squash contacts between game pieces and the robot's shell (hopper, ramps, frame).
// POLLEN and NECTAR are hollow polyethylene balls (manual §9.8) and goBILDA's intake squashes them by ~3 cm on the
// way in, which a rigid sphere cannot do. So every robot ↔ ball touch is a spring on how far the ball would
// overlap the robot (the squash), with Coulomb friction solved at the velocity level. See PHYSICS_MODEL.md.
import { softNormal, type V3 } from './rollers.js';

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Closest point on triangle abc to p (Ericson, Real-Time Collision Detection §5.1.5). */
export function closestOnTriangle(p: V3, a: V3, b: V3, c: V3): V3 {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, scale(ab, d1 / (d1 - d3)));
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, scale(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return add(b, scale(sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const denom = 1 / (va + vb + vc);
  return add(a, add(scale(ab, vb * denom), scale(ac, vc * denom)));
}

/** A triangle mesh in the robot body frame with a uniform grid for "which triangles are near this ball". */
export class SoftShell {
  private readonly cells = new Map<string, number[]>();
  private readonly p: Float64Array;
  private readonly idx: Uint32Array;

  /** @param reach the largest ball radius plus margin; each triangle is filed in every cell within this of it. */
  constructor(
    positions: number[],
    indices: number[],
    readonly cell = 0.02,
    reach = 0.05,
  ) {
    this.p = Float64Array.from(positions);
    this.idx = Uint32Array.from(indices);
    for (let t = 0; t < this.idx.length / 3; t++) {
      // mesh simplification leaves zero-area slivers; closestOnTriangle divides by their area (NaN), so skip them
      const [a, b, c] = [0, 1, 2].map((k) => this.vert(this.idx[3 * t + k]!));
      const ab = sub(b!, a!);
      const ac = sub(c!, a!);
      const n: V3 = [
        ab[1] * ac[2] - ab[2] * ac[1],
        ab[2] * ac[0] - ab[0] * ac[2],
        ab[0] * ac[1] - ab[1] * ac[0],
      ];
      if (Math.hypot(...n) < 1e-12) continue;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 3; k++) {
        const v = this.idx[3 * t + k]! * 3;
        for (let i = 0; i < 3; i++) {
          lo[i] = Math.min(lo[i]!, this.p[v + i]!);
          hi[i] = Math.max(hi[i]!, this.p[v + i]!);
        }
      }
      const c0 = lo.map((v) => Math.floor((v - reach) / cell));
      const c1 = hi.map((v) => Math.floor((v + reach) / cell));
      for (let x = c0[0]!; x <= c1[0]!; x++)
        for (let y = c0[1]!; y <= c1[1]!; y++)
          for (let z = c0[2]!; z <= c1[2]!; z++) {
            const key = `${x},${y},${z}`;
            const list = this.cells.get(key);
            if (list) list.push(t);
            else this.cells.set(key, [t]);
          }
    }
  }

  private vert(i: number): V3 {
    const v = i * 3;
    return [this.p[v]!, this.p[v + 1]!, this.p[v + 2]!];
  }

  /**
   * Squash contacts for a ball at `c` (body frame): one per distinct surface direction (triangles of one face all
   * report the same push, so near-parallel normals are merged and the deepest kept).
   */
  contacts(c: V3, r: number): { point: V3; normal: V3; depth: number }[] {
    const key = [0, 1, 2].map((i) => Math.floor(c[i]! / this.cell)).join(',');
    const tris = this.cells.get(key);
    if (!tris) return [];
    const found: { point: V3; normal: V3; depth: number }[] = [];
    for (const t of tris) {
      const q = closestOnTriangle(
        c,
        this.vert(this.idx[3 * t]!),
        this.vert(this.idx[3 * t + 1]!),
        this.vert(this.idx[3 * t + 2]!),
      );
      const d = sub(c, q);
      const dist = Math.hypot(...d);
      if (dist >= r || dist < 1e-9) continue;
      const normal = scale(d, 1 / dist);
      const depth = r - dist;
      const same = found.find((f) => dot(f.normal, normal) > 0.9);
      if (!same) found.push({ point: q, normal, depth });
      else if (depth > same.depth) Object.assign(same, { point: q, normal, depth });
    }
    return found;
  }
}

/** Ball squash stiffness and friction against the robot's metal and polycarbonate. */
export interface SquashParams {
  /** N per metre of squash (UNVERIFIED: squeeze a POLLEN on a scale). */
  stiffness: number;
  friction: number;
}

/**
 * Impulse on the ball for one squash contact (world frame). `rel` is the ball's surface velocity at the contact
 * relative to the robot's surface there; `invTangentMass` as in rollers.ts.
 */
export function squashImpulse(
  normal: V3,
  depth: number,
  rel: V3,
  m: number,
  invTangentMass: number,
  sq: SquashParams,
  dt: number,
): V3 | undefined {
  const vn = dot(rel, normal);
  const N = softNormal(sq.stiffness, Math.min(depth, 0.04), vn, m, dt);
  if (N === 0) return undefined;
  const slip = sub(rel, scale(normal, vn));
  let jt = scale(slip, -1 / invTangentMass);
  const jmax = sq.friction * N * dt;
  const jl = Math.hypot(...jt);
  if (jl > jmax) jt = scale(jt, jmax / jl);
  return add(scale(normal, N * dt), jt);
}
