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

const GOBILDA_LIST = 'https://www.gobilda.com/yellow-jacket-planetary-gear-motors/ (read 2026-12-27)';
const REV_HD = 'https://docs.revrobotics.com/duo-build/motion/motors/hd-hex-motor.md (read 2026-12-27)';
const REV_CORE = 'https://docs.revrobotics.com/duo-build/motion/motors/core-hex-motor.md (read 2026-12-27)';
const REV_SRS = 'https://docs.revrobotics.com/rev-crossover-products/servo/srs.md (read 2026-12-27)';
const REV_SRS2 =
  'https://docs.revrobotics.com/rev-crossover-products/servo/smart-robot-servo-v2/srs-v2-specifications.md (read 2026-12-27)';
const NEVEREST_40 = 'https://andymark.com/am-2964a (search listing, 2026-12-27)';
const NEVEREST_40_SHOP =
  'https://www.robotshop.com/products/neverest-40-12v-160rpm-350-oz-in-gearmotor-encoder (search listing, 2026-12-27)';
const NEVEREST_20 = 'https://www.andymark.com/am-3637 (search listing, 2026-12-27)';
const NEVEREST_20_SHOP =
  'https://ca.robotshop.com/products/andymark-neverest-orbital-20-12v-340rpm-175-oz-in-gearmotor-w-encoder (search listing, 2026-12-27)';
const AXON_MINI = 'https://docs.axon-robotics.com/servos/mini.md (read 2026-12-27)';
const GOBILDA_SERVO_25_1 = 'https://www.gobilda.com/2000-series-dual-mode-servo-25-1/ (read 2026-12-27)';
const GOBILDA_SERVO_25_4 =
  'https://www.gobilda.com/2000-series-dual-mode-servo-25-4-super-speed/ (read 2026-12-27)';

/** The other Yellow Jackets. All share one motor; its page gives each ratio's speed, torque, counts and weight. */
const yellowJacket = (
  code: string,
  label: string,
  rpm: number,
  kgcm: number,
  counts: number,
  ratio: number,
  mass: number,
): MotorModel => {
  const source = `${GOBILDA_LIST}, page of the 5203-2402-${code}`;
  return {
    id: `gobilda-5203-2402-${code}`,
    kind: 'motor',
    name: `goBILDA 5203 Yellow Jacket ${label}:1 (${rpm} RPM)`,
    vendor: 'goBILDA',
    sku: `5203-2402-${code}`,
    match: new RegExp(`520[234]-\\d{4}-${code}`),
    nominalVoltage: { value: 12, source },
    stallTorque: { value: kgcmToNm(kgcm), source: `${source}: ${kgcm} kg·cm` },
    freeSpeed: { value: rpmToRadS(rpm), source: `${source}: ${rpm} RPM` },
    stallCurrent: { value: 9.2, source },
    freeCurrent: { value: 0.25, source },
    countsPerRev: { value: counts, source: `${source}: ${counts} PPR at the output shaft` },
    gearRatio: { value: ratio, source: `${source}: gear ratio formula` },
    mass: { value: mass, source },
  };
};

/** REV HD Hex motor behind a gearbox. */
const hdHex = (
  id: string,
  name: string,
  match: RegExp,
  rpm: number,
  torque: number,
  ratio: number,
  mass: number,
): MotorModel => ({
  id,
  kind: 'motor',
  name,
  vendor: 'REV Robotics',
  sku: 'REV-41-1291',
  match,
  nominalVoltage: { value: 12, source: REV_HD },
  stallTorque: { value: torque, source: `${REV_HD}: ${torque} Nm` },
  freeSpeed: { value: rpmToRadS(rpm), source: `${REV_HD}: ${rpm} RPM` },
  stallCurrent: { value: 8.5, source: REV_HD },
  freeCurrent: { value: 0.4, source: REV_HD },
  countsPerRev: { value: 28 * ratio, source: `${REV_HD}: 28 counts at the motor, times ${ratio}` },
  gearRatio: { value: ratio, source: `${REV_HD}: ${ratio}:1` },
  mass: { value: mass, source: REV_HD },
});

const P = 1 + 46 / 17;
const Q = 1 + 46 / 11;

export const motors: MotorModel[] = [
  {
    id: 'gobilda-5203-2402-0001',
    kind: 'motor',
    name: 'goBILDA 5203 Yellow Jacket 1:1 (6000 RPM)',
    vendor: 'goBILDA',
    sku: '5203-2402-0001',
    match: /520[234]-\d{4}-0001/,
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
    match: /520[234]-\d{4}-0019/,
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
    match: /520[234]-\d{4}-0051/,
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
    match: /520[234]-\d{4}-0014/,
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
    match: /520[234]-\d{4}-0005/,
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
  yellowJacket('0003', '3.7', 1620, 5.4, 103.8, P, 0.396),
  yellowJacket('0027', '26.9', 223, 38.0, 751.8, Q * Q, 0.437),
  // the 5203 page says 1993.6; the 5202 page and goBILDA's own formula say 1992.6
  yellowJacket('0071', '71.2', 84, 93.6, 1992.6, P * P * Q, 0.486),
  yellowJacket('0100', '99.5', 60, 133.2, 2786.2, P * Q * Q, 0.486),
  yellowJacket('0139', '139', 43, 185, 3895.9, Q ** 3, 0.485),
  yellowJacket('0188', '188', 30, 250, 5281.1, P ** 4, 0.524),
  hdHex('rev-hd-hex', 'REV HD Hex motor, no gearbox (6000 RPM)', /REV-41-1291/i, 6000, 0.105, 1, 0.234),
  hdHex(
    'rev-hd-hex-up-5',
    'REV HD Hex, UltraPlanetary 5:1 (1147 RPM)',
    /ultraplanetary.*\b5:1/i,
    1147,
    0.55,
    5.23,
    0.371,
  ),
  hdHex(
    'rev-hd-hex-up-20',
    'REV HD Hex, UltraPlanetary 20:1 (317 RPM)',
    /ultraplanetary.*\b20:1/i,
    317,
    1.98,
    18.9,
    0.405,
  ),
  hdHex(
    'rev-hd-hex-up-60',
    'REV HD Hex, UltraPlanetary 60:1 (109.5 RPM)',
    /ultraplanetary.*\b60:1/i,
    109.5,
    5.75,
    54.8,
    0.4415,
  ),
  hdHex(
    'rev-hd-hex-spur-20',
    'REV HD Hex, spur or planetary 20:1 (300 RPM)',
    /REV-41-(1298|1064|1211)/i,
    300,
    2.1,
    20,
    0.35,
  ),
  hdHex('rev-hd-hex-spur-40', 'REV HD Hex, spur 40:1 (150 RPM)', /REV-41-(1301|1065)/i, 150, 4.2, 40, 0.35),
  {
    id: 'rev-core-hex',
    kind: 'motor',
    name: 'REV Core Hex (125 RPM)',
    vendor: 'REV Robotics',
    sku: 'REV-41-1300',
    match: /REV-41-1300|core.?hex.?motor/i,
    nominalVoltage: { value: 12, source: REV_CORE },
    stallTorque: { value: 3.2, source: `${REV_CORE}: 3.2 N-m` },
    freeSpeed: { value: rpmToRadS(125), source: `${REV_CORE}: 125 RPM` },
    stallCurrent: { value: 4.4, source: REV_CORE },
    freeCurrent: { value: 0.2, source: 'Estimate: the REV page lists no free current.', unverified: true },
    countsPerRev: { value: 288, source: `${REV_CORE}: 288 counts at the output` },
    gearRatio: { value: 72, source: `${REV_CORE}: 72:1` },
    mass: { value: 0.198, source: `${REV_CORE}: 7 oz` },
  },
  {
    id: 'andymark-neverest-40',
    kind: 'motor',
    name: 'AndyMark NeveRest Classic 40 (160 RPM)',
    vendor: 'AndyMark',
    sku: 'am-2964a',
    match: /am-2964/i,
    nominalVoltage: { value: 12, source: NEVEREST_40 },
    stallTorque: { value: 2.472, source: `${NEVEREST_40}: 1.823 ft-lb [2.472 N-m]` },
    freeSpeed: { value: rpmToRadS(160), source: `${NEVEREST_40_SHOP}: 160 RPM`, unverified: true },
    stallCurrent: { value: 11.5, source: `${NEVEREST_40}: 11.5 A` },
    freeCurrent: { value: 0.5, source: `${NEVEREST_40}: another listing says 0.5 A`, unverified: true },
    countsPerRev: { value: 1120, source: `${NEVEREST_40}: 1120 ticks per revolution` },
    gearRatio: { value: 40, source: `${NEVEREST_40}: 40:1` },
    mass: { value: 0.34, source: 'Estimate: no weight could be read. Check on a scale.', unverified: true },
  },
  {
    id: 'andymark-neverest-orbital-20',
    kind: 'motor',
    name: 'AndyMark NeveRest Orbital 20 (340 RPM)',
    vendor: 'AndyMark',
    sku: 'am-3637',
    match: /am-3637/i,
    nominalVoltage: { value: 12, source: NEVEREST_20 },
    stallTorque: { value: 175 * 0.00706155, source: `${NEVEREST_20_SHOP}: 175 oz-in`, unverified: true },
    freeSpeed: { value: rpmToRadS(340), source: `${NEVEREST_20_SHOP}: 340 RPM`, unverified: true },
    stallCurrent: { value: 11, source: `${NEVEREST_20}: 11 A` },
    freeCurrent: { value: 0.5, source: 'Estimate: taken from the NeveRest Classic 40.', unverified: true },
    countsPerRev: { value: 537.6, source: `${NEVEREST_20}: 134.4 pulses per output turn, 4 counts each` },
    gearRatio: { value: 19.2, source: `${NEVEREST_20}: 19.2:1` },
    mass: { value: 0.34, source: 'Estimate: no weight could be read. Check on a scale.', unverified: true },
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
  {
    id: 'axon-mini-mk2',
    kind: 'servo',
    name: 'Axon MINI MK2',
    vendor: 'Axon Robotics',
    sku: 'Axon MINI MK2',
    match: /axon.?mini/i,
    stallTorque: { value: kgcmToNm(20), source: `${AXON_MINI}: 20 kg·cm at 4.8 V` },
    freeSpeed: { value: rpmToRadS(60 / (6 * 0.11)), source: `${AXON_MINI}: 0.110 s/60° at 4.8 V` },
    mass: { value: 0.06, source: 'Estimate: the Axon page text lists no weight.', unverified: true },
  },
  {
    id: 'gobilda-2000-0025-0001',
    kind: 'servo',
    name: 'goBILDA 2000 Series Dual Mode Servo (25-1)',
    vendor: 'goBILDA',
    sku: '2000-0025-0001',
    match: /2000-0025-0001/,
    stallTorque: { value: kgcmToNm(10.1), source: `${GOBILDA_SERVO_25_1}: 10.1 kg·cm at 4.8 V` },
    freeSpeed: { value: rpmToRadS(66.7), source: `${GOBILDA_SERVO_25_1}: 0.15 s/60° at 4.8 V` },
    mass: { value: 0.058, source: GOBILDA_SERVO_25_1 },
  },
  {
    id: 'gobilda-2000-0025-0004',
    kind: 'servo',
    name: 'goBILDA 2000 Series Dual Mode Servo (25-4, Super Speed)',
    vendor: 'goBILDA',
    sku: '2000-0025-0004',
    match: /2000-0025-0004/,
    stallTorque: { value: kgcmToNm(4.0), source: `${GOBILDA_SERVO_25_4}: 4.0 kg·cm at 4.8 V` },
    freeSpeed: { value: rpmToRadS(180), source: `${GOBILDA_SERVO_25_4}: 0.055 s/60° (180 RPM) at 4.8 V` },
    mass: { value: 0.058, source: GOBILDA_SERVO_25_4 },
  },
  {
    id: 'rev-smart-robot-servo',
    kind: 'servo',
    name: 'REV Smart Robot Servo',
    vendor: 'REV Robotics',
    sku: 'REV-41-1097',
    match: /REV-41-1097|smart.?robot.?servo/i,
    // REV gives 6 V only; a hub feeds 5 V, so the real one is a little slower and weaker
    stallTorque: { value: kgcmToNm(13.5), source: `${REV_SRS}: 13.5 kg-cm at 6 V`, unverified: true },
    freeSpeed: {
      value: rpmToRadS(60 / (6 * 0.13)),
      source: `${REV_SRS}: 0.13 s/60° at 6 V`,
      unverified: true,
    },
    mass: { value: 0.058, source: `${REV_SRS}: 2.05 oz` },
  },
  {
    id: 'rev-smart-robot-servo-v2-ultraspeed',
    kind: 'servo',
    name: 'REV Smart Robot Servo V2, UltraSpeed',
    vendor: 'REV Robotics',
    sku: 'SRS V2 UltraSpeed',
    match: /ultra.?speed/i,
    stallTorque: { value: kgcmToNm(5.6), source: `${REV_SRS2}: 5.6 kg-cm at 6 V`, unverified: true },
    freeSpeed: {
      value: rpmToRadS(60 / (6 * 0.043)),
      source: `${REV_SRS2}: 0.043 s/60° at 6 V`,
      unverified: true,
    },
    mass: { value: 0.06, source: REV_SRS2 },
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
