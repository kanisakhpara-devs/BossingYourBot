import type { Robot } from '@simbot/protocol';
import type { DriveCommand, MassSummary, PieceDef, SimState, StaticMesh } from '@simbot/physics';

export type ToWorker =
  | {
      type: 'load';
      robot: Robot;
      mass: MassSummary;
      start: { x: number; y: number; heading: number };
      field: StaticMesh[];
      pieces: PieceDef[];
    }
  | { type: 'drive'; cmd: DriveCommand; fieldCentric: boolean }
  | { type: 'reset'; start: { x: number; y: number; heading: number } }
  | { type: 'pause'; paused: boolean };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'state'; state: SimState; stepsPerSecond: number }
  | { type: 'error'; message: string };
