// The HIVE: a bi-stable see-saw (manual §9.4). Two V-shaped CELLs on a frame that pivots on 8 mm bearings at
// 43.95 in. It rests on one Blumotion damper with one CELL up; enough game pieces in that CELL tip it onto the other
// damper. It stays put empty because its centre of mass is above the pivot: tilted, the mass leans toward the low
// side. See PHYSICS_MODEL.md § HIVE and QUESTIONS.md (Kanishq's tip calibration).
import type { V3 } from './rollers.js';

export const HIVE = {
  /** Bearing centre height in the field CAD (manual: 43.95 in = 1.1163 m). */
  pivotZ: 1.1165,
  /** Rest tilt from level, rad: the CAD basket base tubes sit at 30°. It swings 2× this to the other damper. */
  rest: (30 * Math.PI) / 180,
  /** UNVERIFIED: estimated mass of one HIVE (ribs, skins, tubes), kg. Only mass × comHeight sets the tip point. */
  mass: 3,
  /**
   * Centre of mass above the pivot in the HIVE's own level frame, m. UNVERIFIED: tuned so Kanishq's table holds
   * (8 POLLEN tip, 7 stay; 3 NECTAR + 3 POLLEN tip, 3 + 2 stay). See hive.test.ts.
   */
  comHeight: 0.0238,
  /** Blumotion dampers as rotational damping, N·m·s/rad (UNVERIFIED: tune to a video of a tip). */
  damping: 1.5,
};

export interface HivePivot {
  /** World pivot point. */
  pivot: V3;
  /** +1 when the CAD pose has the +y CELL up (blue), −1 when the −y CELL is up (red). */
  side: 1 | -1;
}

/** Pivot and resting side of a HIVE collision mesh (world positions). */
export function hivePivot(positions: number[]): HivePivot {
  let lo = Infinity;
  let hi = -Infinity;
  let top = 0;
  for (let i = 0; i < positions.length; i += 3) {
    lo = Math.min(lo, positions[i]!);
    hi = Math.max(hi, positions[i]!);
    if (positions[i + 2]! > positions[top + 2]!) top = i;
  }
  return { pivot: [(lo + hi) / 2, 0, HIVE.pivotZ], side: positions[top + 1]! > 0 ? 1 : -1 };
}

/**
 * Calibration drop (hive.test.ts, scripts/try-hive.ts): NECTAR then POLLEN, parked on the floor and then dropped one
 * every 0.6 s from 0.3 m above the blue HIVE's up CELL (its opening is at y 0.39–0.5 m), so each lands on the lower
 * wall and rolls into the V gently, as a lobbed shot would.
 */
export function cellDrop(nectar: number, pollen: number) {
  const kinds = [...Array<'nectar'>(nectar).fill('nectar'), ...Array<'pollen'>(pollen).fill('pollen')];
  const pieces = kinds.map((kind, i) => ({
    kind,
    color: kind === 'nectar' ? ('blue' as const) : ('yellow' as const),
    r: kind === 'nectar' ? 0.0458 : 0.0355,
    p: [-1.6 + 0.12 * i, 1.6, 0.05] as V3,
  }));
  const xs = [0.2, 0.42, 0.3, 0.14, 0.5, 0.25, 0.36];
  const drops = pieces.map((_, i) => ({ at: 0.6 * i, p: [xs[i % xs.length]!, 0.445, 1.75] as V3 }));
  return { pieces, drops, seconds: 0.6 * pieces.length + 4 };
}

/** Rotation about +x from the CAD pose, rad, of a unit quaternion. */
export const hiveAngle = (q: { x: number; w: number }) => 2 * Math.atan2(q.x, q.w);
