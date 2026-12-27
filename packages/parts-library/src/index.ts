// FTC parts library. RULE: every number has a source. A value we could not confirm is marked UNVERIFIED and
// listed in docs/PHYSICS_MODEL.md to be checked. Never invent a spec.
import { kgcmToNm, rpmToRadS } from '@bossingyourbot/protocol';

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
const GOBILDA_435 =
  'https://www.gobilda.com/5203-series-yellow-jacket-planetary-gear-motor-13-7-1-ratio-24mm-length-8mm-rex-shaft-435-rpm-3-3-5v-encoder/ (read 2026-12-26)';
const GOBILDA_1150 =
  'https://www.gobilda.com/5203-series-yellow-jacket-planetary-gear-motor-5-2-1-ratio-24mm-length-8mm-rex-shaft-1150-rpm-3-3-5v-encoder/ (read 2026-12-26)';
const GOBILDA_6000 =
  'https://www.gobilda.com/5203-series-yellow-jacket-motor-1-1-ratio-24mm-length-8mm-rex-shaft-6000-rpm-3-3-5v-encoder/ (read 2026-12-06)';
const GOBILDA_SERVO_25_2 =
  'https://www.gobilda.com/2000-series-dual-mode-servo-25-2-torque/ (read 2026-12-06)';
const GOBILDA_SERVO_25_3 =
  'https://www.gobilda.com/2000-series-dual-mode-servo-25-3-speed/ (read 2026-12-06)';
const AXON_MAX = 'https://docs.axon-robotics.com/servos/max.md (read 2026-12-26)';
const GOBILDA_MECANUM_104 =
  'https://www.gobilda.com/gripforce-mecanum-wheel-set-o104mm-40a-durometer-rollers/ (read 2026-12-05)';
const SWYFT_SPIKE =
  'https://swyftrobotics.com/electrical/swyft-spike-ftc-planetary-gearmotors (read 2026-12-26)';
const SWYFT_DRIVE = 'https://swyftrobotics.com/kits/swyft-drive-v2 (read 2026-12-26)';

export const motors: MotorModel[] = [
  {
    id: 'gobilda-5203-2402-0001',
    kind: 'motor',
    name: 'goBILDA 5203 Yellow Jacket 1:1 (6000 RPM)',
    vendor: 'goBILDA',
    sku: '5203-2402-0001',
    match: /5203-2402-0001/,
    nominalVoltage: { value: 12, source: GOBILDA_6000 },
    stallTorque: { value: kgcmToNm(1.47), source: `${GOBILDA_6000}: 1.47 kg·cm` },
    freeSpeed: { value: rpmToRadS(6000), source: `${GOBILDA_6000}: 6,000 RPM` },
    stallCurrent: { value: 9.2, source: GOBILDA_6000 },
    freeCurrent: { value: 0.25, source: GOBILDA_6000 },
    countsPerRev: { value: 28, source: `${GOBILDA_6000}: 28 PPR at the output shaft` },
    gearRatio: { value: 1, source: `${GOBILDA_6000}: 1:1` },
    mass: { value: 0.391, source: GOBILDA_6000 },
  },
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
  {
    id: 'gobilda-5203-2402-0014',
    kind: 'motor',
    name: 'goBILDA 5203 Yellow Jacket 13.7:1 (435 RPM)',
    vendor: 'goBILDA',
    sku: '5203-2402-0014',
    match: /5203-2402-0014/,
    nominalVoltage: { value: 12, source: GOBILDA_435 },
    stallTorque: { value: kgcmToNm(18.7), source: `${GOBILDA_435}: 18.7 kg·cm` },
    freeSpeed: { value: rpmToRadS(435), source: `${GOBILDA_435}: 435 RPM` },
    stallCurrent: { value: 9.2, source: GOBILDA_435 },
    freeCurrent: { value: 0.25, source: GOBILDA_435 },
    countsPerRev: { value: 384.5, source: `${GOBILDA_435}: 384.5 PPR at the output shaft` },
    gearRatio: { value: (1 + 46 / 17) ** 2, source: `${GOBILDA_435}: (1+46/17)^2` },
    mass: { value: 0.438, source: GOBILDA_435 },
  },
  {
    id: 'gobilda-5203-2402-0005',
    kind: 'motor',
    name: 'goBILDA 5203 Yellow Jacket 5.2:1 (1150 RPM)',
    vendor: 'goBILDA',
    sku: '5203-2402-0005',
    match: /5203-2402-0005/,
    nominalVoltage: { value: 12, source: GOBILDA_1150 },
    stallTorque: { value: kgcmToNm(7.9), source: `${GOBILDA_1150}: 7.9 kg·cm` },
    freeSpeed: { value: rpmToRadS(1150), source: `${GOBILDA_1150}: 1150 RPM` },
    stallCurrent: { value: 9.2, source: GOBILDA_1150 },
    freeCurrent: { value: 0.25, source: GOBILDA_1150 },
    countsPerRev: { value: 145.1, source: `${GOBILDA_1150}: 145.1 PPR at the output shaft` },
    gearRatio: { value: 1 + 46 / 11, source: `${GOBILDA_1150}: 1+46/11` },
    mass: { value: 0.399, source: GOBILDA_1150 },
  },
  {
    // the page gives the bare motor's speed and torque; at the wheel they are worked out from the module's 12.7:1
    id: 'swyft-drive-v2-86',
    kind: 'motor',
    name: 'SWYFT Drive V2 module, 86 mm wheel (SWYFT Spike motor, 12.7:1)',
    vendor: 'SWYFT Robotics',
    sku: 'SR-DRIVE-V2 with SR-MOTOR-DC-01',
    match: /SR-DRIVE-V2|SR-DRIVE-86/i,
    nominalVoltage: { value: 12, source: SWYFT_SPIKE },
    stallTorque: {
      value: kgcmToNm(1.47 * 12.7),
      source: `${SWYFT_SPIKE}: 1.47 kg·cm at 1:1, times 12.7 with no gear losses`,
      unverified: true,
    },
    freeSpeed: {
      value: rpmToRadS(6000 / 12.7),
      source: `${SWYFT_SPIKE}: 6000 RPM; ${SWYFT_DRIVE}: "approximately 475 RPM wheel speed"`,
    },
    stallCurrent: { value: 9.2, source: `${SWYFT_SPIKE}: listed as "Max Current"`, unverified: true },
    freeCurrent: { value: 0.4, source: `${SWYFT_SPIKE}: "0.4A max"` },
    countsPerRev: { value: 28 * 12.7, source: `${SWYFT_SPIKE}: 28 PPR at the motor, times 12.7` },
    gearRatio: { value: 12.7, source: SWYFT_DRIVE },
    mass: { value: 0.575, source: `${SWYFT_DRIVE}: whole module, with its wheel` },
  },
];

/**
 * A servo in continuous mode, modelled like a small DC motor: torque = stall × (power − ω/free).
 * goBILDA lists speeds and torques at 4.8, 6.0 and 7.4 V; a REV Control/Expansion Hub feeds servos 5 V, so the
 * 4.8 V row (the nearest below 5 V) is used. Continuous-mode speed is not listed separately: the default-mode
 * no-load speed is used (UNVERIFIED for continuous mode).
 */
export interface ServoModel {
  id: string;
  kind: 'servo';
  name: string;
  vendor: string;
  sku: string;
  match: RegExp;
  stallTorque: Spec;
  freeSpeed: Spec;
  mass: Spec;
}

export const servos: ServoModel[] = [
  {
    id: 'gobilda-2000-0025-0002',
    kind: 'servo',
    name: 'goBILDA 2000 Series Dual Mode Servo (25-2, Torque)',
    vendor: 'goBILDA',
    sku: '2000-0025-0002',
    match: /2000-0025-0002/,
    stallTorque: { value: kgcmToNm(17.2), source: `${GOBILDA_SERVO_25_2}: 17.2 kg·cm at 4.8 V` },
    freeSpeed: {
      value: rpmToRadS(40),
      source: `${GOBILDA_SERVO_25_2}: 0.25 s/60° (40 RPM) at 4.8 V, default mode`,
      unverified: true,
    },
    mass: { value: 0.06, source: GOBILDA_SERVO_25_2 },
  },
  {
    id: 'gobilda-2000-0025-0003',
    kind: 'servo',
    name: 'goBILDA 2000 Series Dual Mode Servo (25-3, Speed)',
    vendor: 'goBILDA',
    sku: '2000-0025-0003',
    match: /2000-0025-0003/,
    stallTorque: { value: kgcmToNm(7.9), source: `${GOBILDA_SERVO_25_3}: 7.9 kg·cm at 4.8 V` },
    freeSpeed: {
      value: rpmToRadS(90),
      source: `${GOBILDA_SERVO_25_3}: 0.11 s/60° (90 RPM) at 4.8 V, default mode`,
      unverified: true,
    },
    mass: { value: 0.058, source: GOBILDA_SERVO_25_3 },
  },
  {
    id: 'axon-max-mk2',
    kind: 'servo',
    name: 'Axon MAX MK2',
    vendor: 'Axon Robotics',
    sku: 'Axon MAX MK2',
    match: /axon.?max/i,
    stallTorque: { value: kgcmToNm(28), source: `${AXON_MAX}: 28 kg·cm at 4.8 V` },
    freeSpeed: { value: rpmToRadS(60 / (6 * 0.14)), source: `${AXON_MAX}: 0.14 s/60° at 4.8 V` },
    mass: { value: 0.085, source: AXON_MAX },
  },
];

export function findServo(id: string): ServoModel {
  const m = servos.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown servo model "${id}"`);
  return m;
}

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
  for (const part of [...motors, ...servos, ...wheels]) {
    for (const [key, v] of Object.entries(part)) {
      if (v && typeof v === 'object' && 'unverified' in v) out.push(`${part.name}: ${key}`);
    }
  }
  return out;
}
