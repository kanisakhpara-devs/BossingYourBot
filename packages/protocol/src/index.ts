// Messages shared by the UI, the backend and (later) the Java bridge. One definition, used everywhere.

export * from './kit.js';
export * from './robot.js';
export * from './units.js';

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
  { type: 'hello'; protocol: number; version: string } | { type: 'pong'; t: number };

/** UI → backend over the /ws WebSocket. */
export type ClientMessage = { type: 'ping'; t: number };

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
  /** Does what the status calls for: check again, download the whole app, or restart into the new version. */
  update(): Promise<void>;
}

/** Backend → Electron main, over the utilityProcess parent port. */
export type BackendReadyMessage = { type: 'ready'; port: number };

export function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const m: unknown = JSON.parse(raw);
    if (typeof m === 'object' && m !== null && (m as ClientMessage).type === 'ping') {
      const t = (m as ClientMessage).t;
      if (typeof t === 'number' && Number.isFinite(t)) return { type: 'ping', t };
    }
  } catch {
    // malformed JSON from a client is ignored, never thrown
  }
  return null;
}
