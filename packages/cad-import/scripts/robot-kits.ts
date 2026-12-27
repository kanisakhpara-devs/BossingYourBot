// What to buy for each concept bot. Prices are US dollars, read from the linked pages on PRICES_READ; a line marked
// `guess` has no shop price behind it. Counts come from the CAD and, for Concept Bot 1, its design's own shopping list.
import type { RobotKit } from '@bossingyourbot/protocol';

type Line = RobotKit['buy'][number];
export const PRICES_READ = '2026-12-26';
/** Mid-market rate that day, from xe.com. */
export const RUPEES_PER_DOLLAR = 92.9;

const G = 'https://www.gobilda.com/';
const sku = (id: string) => `${G}search.php?search_query=${id}`;
const goBilda = (id: string, name: string, price: number, count: number, note?: string): Line => ({
  name: `goBILDA ${id} ${name}`,
  count,
  price,
  url: sku(id),
  note,
});
const guess = (name: string, price: number, count: number, note?: string): Line => ({
  name,
  count,
  price,
  note,
  guess: true,
});

const motor = (rpm: 312 | 435 | 1150 | 6000, count: number, note: string) =>
  goBilda(
    { 312: '5203-2402-0019', 435: '5203-2402-0014', 1150: '5203-2402-0005', 6000: '5203-2402-0001' }[rpm],
    `motor, ${rpm} RPM`,
    54.99,
    count,
    note,
  );
const servo = (count: number, note: string) => goBilda('2000-0025-0002', 'servo', 36.99, count, note);
const SHAFT = {
  24: 3.69,
  40: 4.09,
  64: 4.69,
  72: 4.89,
  80: 5.09,
  88: 5.29,
  120: 5.99,
  144: 6.59,
  216: 8.29,
  240: 8.89,
  264: 9.49,
};
const shaft = (mm: keyof typeof SHAFT, count: number, note: string) =>
  goBilda(
    `2106-4008-${String(mm * 10).padStart(4, '0')}`,
    `8 mm REX shaft, ${mm} mm`,
    SHAFT[mm],
    count,
    note,
  );
const bearings = (packs: number, note: string) =>
  goBilda('1611-0514-4008', 'flanged bearings, pack of 2', 5.99, packs, note);
const flywheel = (count: number) => goBilda('3614-0014-0096', 'Rhino wheel, 96 mm', 9.99, count, 'Flywheel');

const electronics: Line[] = [
  { name: 'REV Control Hub', count: 1, price: 375, url: 'https://www.revrobotics.com/rev-31-1595/' },
  { name: 'REV Expansion Hub', count: 1, price: 275, url: 'https://www.revrobotics.com/rev-31-1153/' },
  {
    name: 'REV Switch Cable and Bracket',
    count: 1,
    price: 13,
    url: 'https://www.revrobotics.com/rev-31-1387/',
    note: 'Main power switch',
  },
  goBilda('3100-0012-0020', 'battery, 12 V', 64.99, 1),
  guess('Wires, connectors and cable ties', 40, 1, 'Only types the robot rules allow'),
];

export const KITS: Record<string, Line[]> = {
  'concept-bot-1': [
    ...electronics,
    motor(312, 7, '4 drive, 1 intake, 1 feed, 1 lift'),
    motor(6000, 1, 'Flywheel'),
    servo(5, 'Carousel, gate, turret, hood and cradle. Carousel and turret need continuous mode'),
    goBilda('3625-0202-0104', 'mecanum wheel set, 104 mm', 189.99, 1, 'All 4 wheels'),
    goBilda('1120-0017-0432', 'U-channel, 432 mm', 20.99, 2, 'Side rails'),
    goBilda('1121-0010-0264', 'low-side U-channel, 264 mm', 12.99, 3, 'Cross channels'),
    goBilda('2320-4008-0024', 'miter gear', 15.99, 8, 'A pair for each wheel'),
    goBilda('3613-4008-0048', 'Gecko wheel, 48 mm', 7.99, 12, '10 on the intake, 2 on the feed rollers'),
    flywheel(1),
    goBilda('1310-0016-4008', 'Hyper Hub', 7.99, 6, '4 for the wheels, 2 for the flywheel'),
    goBilda('2500-0010-0240', 'Viper-Slide, 240 mm', 16.99, 4, 'Lift'),
    bearings(11, '22 in all'),
    goBilda('2910-0920-4008', 'shaft collar', 4.99, 17),
    shaft(24, 1, 'Feed link'),
    shaft(40, 2, 'Intake pivots'),
    shaft(64, 1, 'Carousel'),
    shaft(72, 1, 'Front feed roller'),
    shaft(80, 4, 'Wheel axles'),
    shaft(88, 1, 'Rear feed roller'),
    shaft(120, 1, 'Flywheel'),
    shaft(216, 1, 'Intake tie rod'),
    shaft(240, 1, 'Lower intake roller'),
    shaft(264, 1, 'Upper intake roller'),
    goBilda('3412-0009-0215', 'belt, 215 mm', 4.79, 3, 'Both intake belts and the feed motor'),
    goBilda('3412-0009-0390', 'belt, 390 mm', 5.99, 2, 'Carousel and flywheel'),
    goBilda('3423-0006-0280', 'GT2 belt, 280 mm', 4.89, 1, 'Links the two feed rollers'),
    guess('M4 screws, 8 to 30 mm, with locknuts and washers', 45, 1, 'At least 200 screws, some countersunk'),
    guess('M4 x 80 mm screws', 1, 4, 'Through the roof posts'),
    guess('M3 screws and locknuts', 10, 1, '10 of 16 mm (2 countersunk), 4 of 14 mm countersunk, 3 of 8 mm'),
    guess('Lift cord, 1 mm Dyneema, 3 m', 8, 1, 'Four pieces'),
    guess('Low-friction tape or dry PTFE lubricant', 10, 1, 'Under the turret deck'),
  ],
  'concept-bot-2': [
    ...electronics,
    {
      name: 'SWYFT Drive V2, 86 mm',
      count: 1,
      price: 384.99,
      url: 'https://swyftrobotics.com/kits/swyft-drive-v2',
      note: '4 modules with motors and wheels. The CAD guesses their shape, so check the fit first',
    },
    motor(312, 2, 'Ramp and intake'),
    motor(6000, 2, 'Flywheels'),
    servo(1, 'Gate'),
    flywheel(2),
    bearings(3, '6 in all'),
    shaft(120, 2, 'Belt rods, cut to 113 mm'),
    shaft(144, 1, 'Flywheels, cut to 142 mm'),
    shaft(216, 2, 'Tie rods, cut to 212 mm'),
    shaft(240, 2, 'Intake, cut to 236 mm and 220 mm'),
    guess(
      '5 mm HTD belts, 9 mm wide',
      6,
      5,
      'Loops of 175, 226, 249 and two of 308 mm. goBILDA stocks none of these: see the known problems',
    ),
    guess('Grip-face flat belt, 16 mm wide, 3 mm thick', 25, 1, 'Ramp belt, about 580 mm round'),
    guess('Quarter-turn panel fasteners, 6 mm stud', 2, 18, 'Hold the covers and hatches'),
    guess(
      'M4 button screws, 6 to 20 mm',
      20,
      1,
      '101 in all: 60 of 6, 4 of 7, 22 of 8, 4 of 16, 11 of 20 mm',
    ),
    guess('M4 shoulder screws', 1, 16, 'Pegs for the rubber bands'),
    guess('Rubber bands, 4 mm wide', 5, 1, '30 in all, plus spares'),
    guess('Hook-and-loop straps, 16 mm wide', 2, 4, 'Hold the hubs'),
  ],
  'concept-bot-3': [
    ...electronics,
    motor(1150, 4, 'Swerve drive'),
    motor(435, 3, 'Two ramps and the lift'),
    motor(6000, 1, 'Flywheel'),
    {
      name: 'Axon MAX MK2 servo',
      count: 8,
      price: 99.99,
      url: 'https://www.gobilda.com/axon-max-servo-mk2/',
      note: '4 steering, turret, hood, gate and tray',
    },
    {
      name: 'REV Servo Power Module',
      count: 2,
      price: 48.88,
      url: 'https://www.revrobotics.com/rev-11-1144/',
      note: 'REV lists it as discontinued, and the CAD has no place for it yet',
    },
    {
      name: 'REV Color Sensor V3',
      count: 2,
      price: 20.75,
      url: 'https://www.revrobotics.com/rev-31-1557/',
      note: 'One for each ramp',
    },
    bearings(9, '18 in all'),
    guess('6806 bearings, 30 x 42 x 7 mm', 6, 4, 'Swerve steering'),
    shaft(24, 1, 'Lift idler, cut to 20 mm'),
    shaft(64, 4, 'Wheel axles, cut to 50 mm'),
    shaft(144, 3, 'Flywheel, cut to 139 mm, and two arm ties, cut to 126 mm'),
    guess(
      '5 mm HTD belts, 9 mm wide',
      7,
      6,
      '4 for the belt arms, 1 for the flywheel, 1 of 862 mm for the lift',
    ),
    guess('Ribbed silicone belt, 30 mm wide', 25, 2, 'Ramp belts'),
    guess('M4 button screws, 4 to 62 mm, with threadlocker', 45, 1, '224 in all'),
    guess('M3 x 12 mm button screws', 5, 1, '16 in all'),
    guess('M4 locknuts', 6, 1, '46 in all'),
    guess('M4 x 8 mm heat-set inserts', 10, 1, '26 in all'),
    guess('M4 shoulder screws', 1, 8, 'Pegs for the rubber bands'),
    guess('Rubber bands, 4 mm wide', 5, 1, '8 in all, plus spares'),
    guess('Warning and power labels', 2, 3, 'Printed stickers'),
  ],
};

const HUBS =
  'The REV hubs in the CAD are only their rough size. Measure yours before you print what holds them.';
export const PROBLEMS: Record<string, string[]> = {
  'concept-bot-1': [
    HUBS,
    'Printed pulley teeth and servo bores are untested. Print one of each and try it before you print the rest. Metal pulleys with the same number of teeth are the fallback.',
    'You drill the holes that join the printed plates to the channels yourself: 3.4 mm and 4.4 mm bits.',
  ],
  'concept-bot-2': [
    'Its frame is laser-cut and machined aluminium, so printing alone will not build it. Have the cutting files checked by someone qualified before a workshop cuts any metal.',
    'The shape of the SWYFT modules is a guess, because SWYFT publishes no drawing. Measure a real one before you cut any metal.',
    'goBILDA stocks none of its belt lengths. Find them elsewhere, or move the motors to suit a stock belt.',
    'Each side cover prints as two halves that you glue together: a thin lip on the rear half slides inside the front half. Nobody has printed that joint, so test the fit before you glue.',
    HUBS,
  ],
  'concept-bot-3': [
    'Its frame and swerve modules are laser-cut and machined aluminium and steel, so printing alone will not build it. Have the cutting files checked by someone qualified before a workshop cuts any metal.',
    'The swerve modules are its own design and nobody has tested them.',
    'The CAD has no place for the two Servo Power Modules, and no wires.',
    'goBILDA has no 862 mm belt for the lift: its nearest are 840 mm and 890 mm.',
    HUBS,
  ],
};
