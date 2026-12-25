// The robots that come with BossingYourBot. Each folder holds robot.json, robot.glb and, if the robot can handle game
// pieces, shell.json.
import type { PieceDef } from '@bossingyourbot/physics';

export interface SampleRobot {
  id: string;
  name: string;
  dir: string;
  /**
   * G304: a robot starts touching exactly 4 pre-load POLLEN. Where its hopper holds them (body frame), from where four
   * balls settle in the sim; R puts them back. Empty for a robot whose hopper is not simulated.
   */
  preload: PieceDef['p'][];
}

export const robots: [SampleRobot, ...SampleRobot[]] = [
  {
    id: 'gobilda-mecanum-starterbot',
    name: 'goBILDA Starter Bot',
    dir: 'samples/gobilda-mecanum-starterbot/',
    preload: [
      [0.083, -0.056, 0.071],
      [-0.008, -0.011, 0.074],
      [0.029, 0.049, 0.081],
      [0.089, 0.013, 0.078],
    ],
  },
  { id: 'concept-bot-1', name: 'Concept Bot 1', dir: 'samples/concept-bot-1/', preload: [] },
];
