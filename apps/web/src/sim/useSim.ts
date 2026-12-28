import { useEffect, useRef, useState } from 'react';
import type { Robot } from '@bossingyourbot/protocol';
import { snapToWall } from '@bossingyourbot/physics';
import type {
  CarouselState,
  HardwareUse,
  LabelledState,
  MassSummary,
  MatchState,
  PieceDef,
  RobotShell,
  SimState,
  StaticMesh,
} from '@bossingyourbot/physics';
import type { FromWorker, ToWorker } from './messages';

export interface Snap {
  state: SimState;
  /** performance.now() when it arrived */
  at: number;
}
export interface Snaps {
  prev?: Snap;
  last?: Snap;
}

export interface SimStatus {
  ready: boolean;
  error?: string;
  stepsPerSecond: number;
  /** encoder velocity of each non-drive motor, ticks/s, refreshed at 5 Hz for the HUD */
  motorVelocity: Record<string, number>;
  /** what a concept bot holds and does */
  carousel?: CarouselState;
  /** what an imported robot holds, and which of its controls are on */
  labelled?: LabelledState;
  /** the names in a team's code, and what they move */
  uses?: HardwareUse[];
  /** the match being played, if any */
  match?: MatchState;
}

/** G304: touching the perimeter wall on the red side, clear of the LOADING ZONE and the FLOWERs. */
export const START = { x: -1.586, y: 0, heading: 0 };

/** START with this robot's own back against the wall. */
export const startFor = (robot: Robot) => snapToWall(robot.collider, START);

/** Runs the physics worker for one robot. Snapshots go into a ref (read every frame), not React state. */
export function useSim(
  robot: Robot | undefined,
  mass: MassSummary | undefined,
  field: { meshes: StaticMesh[]; pieces: PieceDef[] } | undefined,
  shell?: RobotShell,
) {
  const snaps = useRef<Snaps>({});
  const worker = useRef<Worker | undefined>(undefined);
  const [status, setStatus] = useState<SimStatus>({ ready: false, stepsPerSecond: 0, motorVelocity: {} });

  useEffect(() => {
    if (!robot || !mass || !field) return;
    const w = new Worker(new URL('./physics.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    let lastStatus = 0;
    let lastPeriod: string | undefined;
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'state') {
        const now = performance.now();
        snaps.current = { prev: snaps.current.last, last: { state: m.state, at: now } };
        if (now - lastStatus > 200 || m.match?.period !== lastPeriod) {
          lastStatus = now;
          lastPeriod = m.match?.period;
          setStatus((s) => ({
            ...s,
            stepsPerSecond: m.stepsPerSecond,
            motorVelocity: m.state.motorVelocity,
            carousel: m.state.carousel,
            labelled: m.state.labelled,
            match: m.match,
          }));
        }
      } else if (m.type === 'ready') setStatus((s) => ({ ...s, ready: true, error: undefined }));
      else if (m.type === 'teamUses') setStatus((s) => ({ ...s, uses: m.uses }));
      else setStatus((s) => ({ ...s, error: m.message }));
    };
    w.onerror = (e) => setStatus((s) => ({ ...s, error: e.message || 'Physics worker failed to start' }));
    w.postMessage({
      type: 'load',
      robot,
      mass,
      start: startFor(robot),
      field: field.meshes,
      pieces: field.pieces,
      shell,
    } satisfies ToWorker);
    return () => {
      w.terminate();
      worker.current = undefined;
      snaps.current = {};
      setStatus({ ready: false, stepsPerSecond: 0, motorVelocity: {} });
    };
  }, [robot, mass, field, shell]);

  const send = (m: ToWorker) => worker.current?.postMessage(m);
  return { snaps, status, send };
}

/** Pose between the last two snapshots (renders ~one snapshot behind, which hides worker timing jitter). */
export function interpolate(s: Snaps, now: number) {
  const { prev, last } = s;
  if (!last) return undefined;
  if (!prev)
    return { x: last.state.p[0], y: last.state.p[1], heading: last.state.heading, state: last.state };
  const span = Math.max(last.at - prev.at, 1);
  const a = Math.min(Math.max((now - last.at) / span, 0), 1);
  const lerp = (u: number, v: number) => u + (v - u) * a;
  let dh = last.state.heading - prev.state.heading;
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  return {
    x: lerp(prev.state.p[0], last.state.p[0]),
    y: lerp(prev.state.p[1], last.state.p[1]),
    heading: prev.state.heading + dh * a,
    state: last.state,
  };
}
