// The robots that come with BossingYourBot. Each folder holds robot.json, robot.glb and, if the robot can handle game
// pieces, shell.json.
import type { Robot } from '@bossingyourbot/protocol';
import type { PieceDef, RobotShell } from '@bossingyourbot/physics';

export interface SampleRobot {
  id: string;
  name: string;
  /** One line for the home page. */
  about: string;
  dir: string;
  /**
   * G304: a robot starts touching exactly 4 pre-load POLLEN. Where its hopper holds them (body frame), from where four
   * balls settle in the sim; R puts them back. The concept bots hold them where their CAD does.
   */
  preload: PieceDef['p'][];
  /** Its files, for a robot from a zip (importedRobots.ts) instead of a folder; glb is a URL. */
  imported?: { robot: Robot; shell?: RobotShell; glb: string };
}

export const glbUrl = (r: SampleRobot) => r.imported?.glb ?? `${r.dir}robot.glb`;

export const robots: [SampleRobot, ...SampleRobot[]] = [
  {
    id: 'gobilda-mecanum-starterbot',
    name: 'goBILDA Starter Bot',
    about: 'The kit robot. You aim it yourself.',
    dir: 'samples/gobilda-mecanum-starterbot/',
    preload: [
      [0.083, -0.056, 0.071],
      [-0.008, -0.011, 0.074],
      [0.029, 0.049, 0.081],
      [0.089, 0.013, 0.078],
    ],
  },
  {
    id: 'concept-bot-1',
    name: 'Concept Bot 1',
    about: 'Aims by itself and places in FLOWERs.',
    dir: 'samples/concept-bot-1/',
    preload: [
      [0.122, 0, 0.081],
      [0.05, 0.072, 0.081],
      [-0.022, 0, 0.081],
      [0.05, -0.072, 0.081],
    ],
  },
  {
    id: 'concept-bot-2',
    name: 'Concept Bot 2',
    about: 'Shoots POLLEN and NECTAR, and turns itself to aim.',
    dir: 'samples/concept-bot-2/',
    preload: [
      [-0.04, 0, 0.188],
      [0.021, 0, 0.152],
      [0.082, 0, 0.115],
      [0.143, 0, 0.078],
    ],
  },
  {
    id: 'concept-bot-3',
    name: 'Concept Bot 3',
    about: 'Shoots both balls while it drives, and places in FLOWERs.',
    dir: 'samples/concept-bot-3/',
    preload: [
      [0.071, 0, 0.096],
      [-0.071, 0, 0.096],
      [0.13, 0, 0.056],
      [-0.13, 0, 0.056],
    ],
  },
];
