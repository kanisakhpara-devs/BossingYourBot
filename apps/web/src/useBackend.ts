import { useEffect, useState } from 'react';
import type { ServerMessage } from '@bossingyourbot/protocol';
import { teamCode } from './teamCode';

export type BackendStatus =
  { state: 'connecting' } | { state: 'connected'; version: string; rttMs?: number } | { state: 'offline' };

/** Connects to the backend's /ws on the page's own origin; retries every 2 s while offline. */
export function useBackend(): BackendStatus {
  const [status, setStatus] = useState<BackendStatus>({ state: 'connecting' });

  useEffect(() => {
    let ws: WebSocket | undefined;
    let retry: number | undefined;
    let ping: number | undefined;
    let stopped = false;

    const connect = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as ServerMessage;
        if (m.type === 'hello') {
          setStatus({ state: 'connected', version: m.version });
          teamCode.connected((c) => ws?.send(JSON.stringify(c)));
          const sendPing = () => ws?.send(JSON.stringify({ type: 'ping', t: performance.now() }));
          sendPing();
          ping = window.setInterval(sendPing, 2000);
        } else if (m.type === 'pong') {
          setStatus((s) => (s.state === 'connected' ? { ...s, rttMs: performance.now() - m.t } : s));
        } else teamCode.receive(m);
      };
      ws.onclose = () => {
        window.clearInterval(ping);
        teamCode.connected(undefined);
        if (stopped) return;
        setStatus({ state: 'offline' });
        retry = window.setTimeout(connect, 2000);
      };
    };
    connect();

    return () => {
      stopped = true;
      window.clearTimeout(retry);
      window.clearInterval(ping);
      ws?.close();
    };
  }, []);

  return status;
}
