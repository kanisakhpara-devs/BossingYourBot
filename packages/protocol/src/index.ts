// Messages shared by the UI, the backend and (later) the Java bridge. One definition, used everywhere.

export * from './kit.js';
export * from './robot.js';
export * from './teamCode.js';
export * from './units.js';

import type { HubSense, TeamCodeMessage, TeamCodeRequest } from './teamCode.js';

export const PROTOCOL_VERSION = 1;
export const DEFAULT_BACKEND_PORT = 47820;

export interface HealthResponse {
  ok: true;
  app: 'bossingyourbot';
  version: string;
  protocol: number;
  uptimeS: number;
}

/** Backend → UI over the /ws WebSocket. */
export type ServerMessage =
  { type: 'hello'; protocol: number; version: string } | { type: 'pong'; t: number } | TeamCodeMessage;

/** UI → backend over the /ws WebSocket. */
export type ClientMessage = { type: 'ping'; t: number } | TeamCodeRequest;

/** Where the installed app is with its updates, Electron main → UI (apps/desktop/src/preload.cts). */
export interface UpdateStatus {
  /** The version that is running. */
  version: string;
  /** big: it cannot patch this version, so the driver has to agree to download the whole app. */
  state: 'checking' | 'newest' | 'failed' | 'downloading' | 'big' | 'ready';
  /** The newer version, once there is one. */
  next?: string;
  /** What changed in it: patch-notes.txt without its first line. */
  notes?: string;
  percent?: number;
  /** Size of the whole app. */
  megabytes?: number;
}

/** What the desktop window adds to the page as `window.desktop`; a normal browser has none of it. */
export interface DesktopBridge {
  /** Undefined when the app is not installed (npm run start:desktop). */
  updateStatus(): Promise<UpdateStatus | undefined>;
  onUpdateStatus(listener: (s: UpdateStatus) => void): void;
  /** Asks for a folder. Undefined when the person changes their mind. */
  pickFolder(): Promise<string | undefined>;
  /** Does what the status calls for: check again, download the whole app, or restart into the new version. */
  update(): Promise<void>;
}

/** Backend → Electron main, over the utilityProcess parent port. */
export type BackendReadyMessage = { type: 'ready'; port: number };

const text = (v: unknown): v is string => typeof v === 'string' && v.length < 1000;

export function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const m = JSON.parse(raw) as Partial<Record<string, unknown>> | null;
    switch (m?.type) {
      case 'ping':
        return typeof m.t === 'number' && Number.isFinite(m.t) ? { type: 'ping', t: m.t } : null;
      case 'team.open':
        return text(m.path) ? { type: 'team.open', path: m.path } : null;
      case 'team.init':
        return text(m.opMode) ? { type: 'team.init', opMode: m.opMode } : null;
      case 'team.close':
      case 'team.start':
      case 'team.stop':
        return { type: m.type };
      case 'team.sense':
        // our own worker sends it 60 times a second, and only the team's program reads it
        return typeof m.sense === 'object' && m.sense
          ? { type: 'team.sense', sense: m.sense as HubSense }
          : null;
    }
  } catch {
    // malformed JSON from a client is ignored, never thrown
  }
  return null;
}
