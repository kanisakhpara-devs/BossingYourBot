import type { Robot } from '@bossingyourbot/protocol';
import type {
  DriveCommand,
  HardwareMatch,
  HardwareUse,
  MassSummary,
  MatchState,
  PieceDef,
  RobotShell,
  SimState,
  StaticMesh,
} from '@bossingyourbot/physics';
import type { FtcGamepad } from '../input/gamepad';

export type ToWorker =
  | {
      type: 'load';
      robot: Robot;
      mass: MassSummary;
      start: { x: number; y: number; heading: number };
      field: StaticMesh[];
      pieces: PieceDef[];
      /** the robot's ball-handling shell (shell.json), if it has one */
      shell?: RobotShell;
    }
  /** pressed: ids of an imported robot's controls that are held down */
  | { type: 'drive'; cmd: DriveCommand; pad: FtcGamepad; pressed: string[]; fieldCentric: boolean }
  | { type: 'reset'; start: { x: number; y: number; heading: number } }
  /** resets the robot and the field and starts a match for the red alliance */
  | { type: 'startMatch'; start: { x: number; y: number; heading: number } }
  | { type: 'pause'; paused: boolean }
  /** A team's own code drives, instead of the app's controls */
  | { type: 'team'; on: boolean }
  /** what the driver picked for names in the code that the hub would match differently */
  | { type: 'teamNames'; chosen: HardwareMatch }
  /** goBILDA's LAUNCHER_TARGET_VELOCITY as the driver tunes it */
  | { type: 'launcherTarget'; ticksPerSecond: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'state'; state: SimState; stepsPerSecond: number; match?: MatchState }
  /** the names a team's code uses, and what they move on this robot */
  | { type: 'teamUses'; uses: HardwareUse[] }
  | { type: 'error'; message: string };
