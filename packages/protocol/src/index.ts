// Messages shared by the UI, the backend and (later) the Java bridge. One definition, used everywhere.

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
