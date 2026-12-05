// FTC parts library. RULE: every number has a source. A value we could not confirm is marked UNVERIFIED and
// listed in docs/PHYSICS_MODEL.md for Kanishq to check. Never invent a spec.
import { kgcmToNm, rpmToRadS } from '@simbot/protocol';

export interface Spec<T = number> {
  value: T;
  source: string;
  unverified?: true;
}

export interface MotorModel {
  id: string;
  kind: 'motor';
  name: string;
  vendor: string;
  sku: string;
  /** Matches part names / part numbers in CAD. */
  match: RegExp;
  nominalVoltage: Spec;
  /** At the output shaft (after the built-in gearbox), N·m at nominal voltage. */
  stallTorque: Spec;
  /** At the output shaft, rad/s at nominal voltage. */
  freeSpeed: Spec;
  stallCurrent: Spec;
  freeCurrent: Spec;
  /** Encoder counts per output shaft revolution. */
  countsPerRev: Spec;
  gearRatio: Spec;
  mass: Spec;
}

export interface WheelModel {
  id: string;
  kind: 'wheel';
  name: string;
  vendor: string;
  sku: string;
  match: RegExp;
  type: 'mecanum' | 'omni' | 'traction';
  diameter: Spec;
  mass: Spec;
}

const GOBILDA_312 =
  'https://www.gobilda.com/5203-series-yellow-jacket-planetary-gear-motor-19-2-1-ratio-24mm-length-8mm-rex-shaft-312-rpm-3-3-5v-encoder/ (read 2026-12-05)';
const GOBILDA_117 =
  'https://www.gobilda.com/5203-series-yellow-jacket-planetary-gear-motor-50-9-1-ratio-24mm-length-8mm-rex-shaft-117-rpm-3-3-5v-encoder/ (read 2026-12-05)';
const GOBILDA_MECANUM_104 =
  'https://www.gobilda.com/gripforce-mecanum-wheel-set-o104mm-40a-durometer-rollers/ (read 2026-12-05)';

export const motors: MotorModel[] = [
  {
    id: 'gobilda-5203-2402-0019',
    kind: 'motor',
    name: 'goBILDA 5203 Yellow Jacket 19.2:1 (312 RPM)',
    vendor: 'goBILDA',
    sku: '5203-2402-0019',
    match: /5203-2402-0019/,
    nominalVoltage: { value: 12, source: GOBILDA_312 },
    stallTorque: { value: kgcmToNm(24.3), source: `${GOBILDA_312}: 24.3 kg·cm` },
    freeSpeed: { value: rpmToRadS(312), source: `${GOBILDA_312}: 312 RPM` },
    stallCurrent: { value: 9.2, source: GOBILDA_312 },
    freeCurrent: { value: 0.25, source: GOBILDA_312 },
    countsPerRev: { value: 537.7, source: `${GOBILDA_312}: 537.7 PPR at the output shaft` },
    gearRatio: { value: (1 + 46 / 17) * (1 + 46 / 11), source: `${GOBILDA_312}: (1+46/17)*(1+46/11)` },
    mass: { value: 0.437, source: GOBILDA_312 },
  },
  {
    id: 'gobilda-5203-2402-0051',
    kind: 'motor',
    name: 'goBILDA 5203 Yellow Jacket 50.9:1 (117 RPM)',
    vendor: 'goBILDA',
    sku: '5203-2402-0051',
    match: /5203-2402-0051/,
    nominalVoltage: { value: 12, source: GOBILDA_117 },
    stallTorque: { value: kgcmToNm(68.4), source: `${GOBILDA_117}: 68.4 kg·cm` },
    freeSpeed: { value: rpmToRadS(117), source: `${GOBILDA_117}: 117 RPM` },
    stallCurrent: { value: 9.2, source: GOBILDA_117 },
    freeCurrent: { value: 0.25, source: GOBILDA_117 },
    countsPerRev: { value: 1425.1, source: `${GOBILDA_117}: 1,425.1 PPR at the output shaft` },
    gearRatio: { value: (1 + 46 / 17) ** 3, source: `${GOBILDA_117}: (1+46/17)^3` },
    mass: { value: 0.481, source: GOBILDA_117 },
  },
];

export const wheels: WheelModel[] = [
  {
    id: 'gobilda-gripforce-mecanum-104',
    kind: 'wheel',
    name: 'goBILDA GripForce Mecanum Wheel, 104 mm, 40A rollers',
    vendor: 'goBILDA',
    sku: '3625-0202-0104 (set); single wheels 3625-0001-0104 / 3625-0100-0104',
    match: /3625-0(001|100|202)-0104/,
    type: 'mecanum',
    diameter: { value: 0.104, source: `${GOBILDA_MECANUM_104}: "Ø104mm" in the product name` },
    mass: {
      value: 0.25,
      source: 'Estimate; the goBILDA page lists a weight row but no value could be read. Check on a scale.',
      unverified: true,
    },
  },
];

export function findMotor(id: string): MotorModel {
  const m = motors.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown motor model "${id}"`);
  return m;
}

/** Every UNVERIFIED value in the library, for the docs and the validation panel. */
export function unverifiedSpecs(): string[] {
  const out: string[] = [];
  for (const part of [...motors, ...wheels]) {
    for (const [key, v] of Object.entries(part)) {
      if (v && typeof v === 'object' && 'unverified' in v) out.push(`${part.name}: ${key}`);
    }
  }
  return out;
}
