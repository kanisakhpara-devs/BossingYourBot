import type { Robot } from '@bossingyourbot/protocol';
import { combineMassProps } from './massProps.js';
import type { MassSummary } from './sim.js';

/** Whole-robot mass properties from its parts plus ballast (at the CoM). Products of inertia are dropped. */
export function robotMass(robot: Robot): MassSummary {
  const parts = robot.parts.map((p) => ({ mass: p.mass.value, com: p.com.value, inertia: p.inertia.value }));
  const m = combineMassProps(parts);
  const ballast = robot.ballast?.value ?? 0;
  const total =
    ballast > 0 ? combineMassProps([m, { mass: ballast, com: m.com, inertia: [0, 0, 0, 0, 0, 0] }]) : m;
  return {
    mass: total.mass,
    com: total.com,
    inertia: [total.inertia[0], total.inertia[1], total.inertia[2]],
  };
}
