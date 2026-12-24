// Combining part mass properties into one rigid body (parallel axis theorem).
import type { Inertia, Vec3 } from '@bossingyourbot/protocol';

export interface MassProps {
  mass: number;
  com: Vec3;
  /** About `com`: Ixx, Iyy, Izz, Ixy, Ixz, Iyz (tensor convention, products are +∫xy dm terms negated). */
  inertia: Inertia;
}

/**
 * Sums parts (each with its own CoM and inertia about that CoM, already expressed in the body frame) into one
 * body. I_total = Σ [ I_i + m_i (|d|² E − d dᵀ) ], d = com_i − com.
 */
export function combineMassProps(parts: MassProps[]): MassProps {
  const mass = parts.reduce((s, p) => s + p.mass, 0);
  if (mass <= 0) throw new Error('Total mass must be positive');
  const com: Vec3 = [0, 0, 0];
  for (const p of parts) for (let k = 0; k < 3; k++) com[k]! += (p.mass * p.com[k]!) / mass;

  const I: Inertia = [0, 0, 0, 0, 0, 0];
  for (const p of parts) {
    const [dx, dy, dz] = [p.com[0] - com[0], p.com[1] - com[1], p.com[2] - com[2]];
    const m = p.mass;
    I[0] += p.inertia[0] + m * (dy * dy + dz * dz);
    I[1] += p.inertia[1] + m * (dx * dx + dz * dz);
    I[2] += p.inertia[2] + m * (dx * dx + dy * dy);
    I[3] += p.inertia[3] - m * dx * dy;
    I[4] += p.inertia[4] - m * dx * dz;
    I[5] += p.inertia[5] - m * dy * dz;
  }
  return { mass, com, inertia: I };
}

/** Solid box about its own centre. */
export function boxInertia(mass: number, size: Vec3): Inertia {
  const [x, y, z] = size;
  return [
    (mass * (y * y + z * z)) / 12,
    (mass * (x * x + z * z)) / 12,
    (mass * (x * x + y * y)) / 12,
    0,
    0,
    0,
  ];
}
