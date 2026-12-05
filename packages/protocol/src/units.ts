// SI inside, metric or imperial only at the edges (display and data entry).

export const IN = 0.0254; // m
export const LB = 0.45359237; // kg
export const KGF = 9.80665; // N per kg-force
export const RPM = (2 * Math.PI) / 60; // rad/s per rpm

export const inToM = (inches: number) => inches * IN;
export const mToIn = (m: number) => m / IN;
export const kgcmToNm = (kgcm: number) => (kgcm * KGF) / 100;
export const rpmToRadS = (rpm: number) => rpm * RPM;

export type UnitSystem = 'metric' | 'imperial';

export type Quantity = 'length' | 'distance' | 'mass' | 'speed' | 'torque' | 'force' | 'angle';

const DISPLAY: Record<Quantity, Record<UnitSystem, { unit: string; fromSI: (v: number) => number }>> = {
  length: {
    metric: { unit: 'mm', fromSI: (v) => v * 1000 },
    imperial: { unit: 'in', fromSI: (v) => v / IN },
  },
  distance: {
    metric: { unit: 'm', fromSI: (v) => v },
    imperial: { unit: 'ft', fromSI: (v) => v / (12 * IN) },
  },
  mass: { metric: { unit: 'kg', fromSI: (v) => v }, imperial: { unit: 'lb', fromSI: (v) => v / LB } },
  speed: {
    metric: { unit: 'm/s', fromSI: (v) => v },
    imperial: { unit: 'ft/s', fromSI: (v) => v / (12 * IN) },
  },
  torque: {
    metric: { unit: 'N·m', fromSI: (v) => v },
    imperial: { unit: 'in·lb', fromSI: (v) => v / (IN * LB * KGF) },
  },
  force: {
    metric: { unit: 'N', fromSI: (v) => v },
    imperial: { unit: 'lbf', fromSI: (v) => v / (LB * KGF) },
  },
  angle: {
    metric: { unit: '°', fromSI: (v) => (v * 180) / Math.PI },
    imperial: { unit: '°', fromSI: (v) => (v * 180) / Math.PI },
  },
};

/** Formats an SI value for display, e.g. formatSI(1.7, 'speed', 'imperial') → "5.58 ft/s". */
export function formatSI(value: number, q: Quantity, system: UnitSystem, digits = 2): string {
  const d = DISPLAY[q][system];
  return `${d.fromSI(value).toFixed(digits)} ${d.unit}`;
}
