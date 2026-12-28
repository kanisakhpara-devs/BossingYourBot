import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import {
  PROTOCOL_VERSION,
  parseClientMessage,
  type HealthResponse,
  type ServerMessage,
} from '@bossingyourbot/protocol';
import { TeamCode } from './teamCode/index.js';

export const VERSION = '0.1.0';

export interface ServerOptions {
  /** 0 picks a free port. */
  port: number;
  /** Built web app to serve at /. Omitted in dev, where Vite serves the UI. */
  staticDir?: string;
}

export interface RunningServer {
  port: number;
  close(): Promise<void>;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
};

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const HOST = '127.0.0.1'; // never listen on the network: BossingYourBot is local only

export async function startServer(opts: ServerOptions): Promise<RunningServer> {
  const startedAt = Date.now();
  const staticRoot = opts.staticDir ? resolve(opts.staticDir) : undefined;

  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end('internal error');
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://${HOST}`);
    if (url.pathname === '/api/health') {
      const body: HealthResponse = {
        ok: true,
        app: 'bossingyourbot',
        version: VERSION,
        protocol: PROTOCOL_VERSION,
        uptimeS: (Date.now() - startedAt) / 1000,
      };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
      return;
    }
    if (!staticRoot) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    // Resolve inside staticRoot only; anything that escapes it is a 404.
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    let file = join(staticRoot, rel || 'index.html');
    if (file !== staticRoot && !file.startsWith(staticRoot + sep)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const s = await stat(file).catch(() => null);
    if (!s || s.isDirectory()) file = join(staticRoot, 'index.html'); // SPA fallback
    const data = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      // Built app only (dev uses Vite, which needs inline scripts). 'wasm-unsafe-eval' is for Rapier/OCCT WASM.
      'content-security-policy':
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob:; worker-src 'self' blob:; " +
        // blob: the model of an imported robot (importedRobots.ts). bossbotix.org: the one-time city question (apps/web/src/city.ts)
        "connect-src 'self' blob: ws://127.0.0.1:* https://bossbotix.org",
    });
    res.end(data);
  }

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    // Only our own page may connect: any website can reach 127.0.0.1, and from here programs are started. In dev the page is
    // Vite's, on another port.
    verifyClient: ({ origin, req }: { origin?: string; req: IncomingMessage }) =>
      !origin || (LOCAL.test(origin) && (!staticRoot || origin === `http://${req.headers.host}`)),
  });
  const teamCode = new TeamCode((m) => {
    const text = JSON.stringify(m);
    for (const c of wss.clients) if (c.readyState === c.OPEN) c.send(text);
  });
  wss.on('connection', (ws) => {
    const send = (m: ServerMessage) => ws.send(JSON.stringify(m));
    send({ type: 'hello', protocol: PROTOCOL_VERSION, version: VERSION });
    send({ type: 'team.state', state: teamCode.state });
    ws.on('close', () => {
      if (!wss.clients.size) teamCode.stop(); // nobody is watching the robot any more
    });
    ws.on('message', (data) => {
      const msg = parseClientMessage(String(data));
      switch (msg?.type) {
        case 'ping':
          return send({ type: 'pong', t: msg.t });
        case 'team.open':
          return void teamCode.open(msg.path);
        case 'team.close':
          return teamCode.close();
        case 'team.init':
          return teamCode.init(msg.opMode);
        case 'team.start':
          return teamCode.startOpMode();
        case 'team.stop':
          return teamCode.stop();
        case 'team.sense':
          return teamCode.sense(msg.sense);
      }
    });
  });

  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(opts.port, HOST, () => ok());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : opts.port;

  return {
    port,
    close: () =>
      new Promise<void>((ok) => {
        teamCode.close();
        for (const c of wss.clients) c.terminate();
        wss.close();
        server.close(() => ok());
      }),
  };
}
