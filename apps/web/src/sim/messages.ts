import type { Robot } from '@bossingyourbot/protocol';
import type {
  DriveCommand,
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
  | { type: 'drive'; cmd: DriveCommand; pad: FtcGamepad; fieldCentric: boolean }
  | { type: 'reset'; start: { x: number; y: number; heading: number } }
  /** resets the robot and the field and starts a match for the red alliance */
  | { type: 'startMatch'; start: { x: number; y: number; heading: number } }
  | { type: 'pause'; paused: boolean }
  /** goBILDA's LAUNCHER_TARGET_VELOCITY as the driver tunes it */
  | { type: 'launcherTarget'; ticksPerSecond: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'state'; state: SimState; stepsPerSecond: number; match?: MatchState }
  | { type: 'error'; message: string };
