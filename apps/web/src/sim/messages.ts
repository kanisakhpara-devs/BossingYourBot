import type { Robot } from '@simbot/protocol';
import type { DriveCommand, MassSummary, PieceDef, RobotShell, SimState, StaticMesh } from '@simbot/physics';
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
  | { type: 'pause'; paused: boolean }
  /** goBILDA's LAUNCHER_TARGET_VELOCITY as the driver tunes it */
  | { type: 'launcherTarget'; ticksPerSecond: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'state'; state: SimState; stepsPerSecond: number }
  | { type: 'error'; message: string };
