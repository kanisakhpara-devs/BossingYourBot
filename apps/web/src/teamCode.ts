// The page's side of running a team's own FTC code: what the backend says about it, and what the driver chose.
import { useSyncExternalStore } from 'react';
import type { ClientMessage, ServerMessage, TeamCodeState } from '@bossingyourbot/protocol';
import type { HardwareMatch, MatchState } from '@bossingyourbot/physics';

const LOG_LINES = 60;

let send: ((m: ClientMessage) => void) | undefined;
let code: TeamCodeState = { project: 'closed', problems: [], opModes: [], running: 'no' };
/** Apart from the state, as they change 20 times a second and only their own box should be drawn again. */
let telemetry: readonly string[] = [];
let log: readonly string[] = [];
let whenReady: ((ready: boolean) => void) | undefined;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** useBackend passes on its connection, and everything that comes over it. */
export const teamCode = {
  connected(to: typeof send) {
    send = to;
  },
  receive(m: ServerMessage) {
    if (m.type === 'team.state') {
      if (m.state.running === 'init' && code.running === 'no') log = [];
      if (m.state.project === 'busy' && code.project !== 'busy') telemetry = log = [];
      code = m.state;
      if (code.running === 'waiting' || (code.running === 'no' && code.crash)) {
        whenReady?.(code.running === 'waiting');
        whenReady = undefined;
      }
    } else if (m.type === 'team.telemetry') telemetry = m.lines;
    else if (m.type === 'team.log') log = [...log, m.line].slice(-LOG_LINES);
    else return;
    tell();
  },
  open: (path: string) => send?.({ type: 'team.open', path }),
  /** `then` hears once whether it is ready to start, or false if it crashed before that. */
  init(opMode: string, then?: (ready: boolean) => void) {
    whenReady = then;
    code = { ...code, crash: undefined };
    send?.({ type: 'team.init', opMode });
  },
  start: () => send?.({ type: 'team.start' }),
  stop() {
    whenReady = undefined;
    send?.({ type: 'team.stop' });
  },
};

export const useTeamCode = () => useSyncExternalStore(subscribe, () => code);
export const useTelemetry = () => useSyncExternalStore(subscribe, () => telemetry);
export const useCodeLog = () => useSyncExternalStore(subscribe, () => log);

/** What the driver picked, kept in this browser. */
export interface TeamCodeChoice {
  path?: string;
  /** Classes of the OpModes for each half of a match. */
  auto?: string;
  teleop?: string;
}
const CHOICE = 'bossingyourbot.teamCode';
const namesKey = (robot: string) => `bossingyourbot.codeNames.${robot}`;

const read = <T extends object>(key: string): Partial<T> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return typeof v === 'object' && v ? v : {};
  } catch {
    return {}; // blocked or damaged storage
  }
};
const write = (key: string, value: object) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // see above
  }
};
export const loadChoice = () => read<TeamCodeChoice>(CHOICE);
export const saveChoice = (c: TeamCodeChoice) => write(CHOICE, c);
export const loadNames = (robot: string) => read<HardwareMatch>(namesKey(robot)) as HardwareMatch;
export const saveNames = (robot: string, m: HardwareMatch) => write(namesKey(robot), m);

export type MatchStep = 'init-auto' | 'init-teleop' | 'start' | 'stop' | undefined;

/** What to do with the team's OpModes now, so that a match runs the auto and then the TeleOp by itself. */
export function matchStep(
  period: MatchState['period'],
  { running, opMode }: Pick<TeamCodeState, 'running' | 'opMode'>,
  { auto, teleop }: TeamCodeChoice,
  /** The TeleOp has had its Init: one that ended early or crashed stays off. */
  tried: boolean,
): MatchStep {
  const busy = running !== 'no';
  if (period === 'auto') return undefined; // it was started together with the match
  if (period === 'transition' || period === 'teleop') {
    if (busy && opMode === auto) return running === 'stopping' ? undefined : 'stop';
    if (!busy) return teleop && !tried ? 'init-teleop' : undefined;
    return period === 'teleop' && running === 'waiting' ? 'start' : undefined;
  }
  return busy && running !== 'stopping' ? 'stop' : undefined;
}
