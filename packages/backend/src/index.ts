// Backend entry. Run as `node dist/index.js` in dev, or forked by Electron as a utilityProcess.
import { DEFAULT_BACKEND_PORT, type BackendReadyMessage } from '@bossingyourbot/protocol';
import { startServer } from './server.js';

// Electron's utilityProcess exposes process.parentPort; plain Node does not.
const parentPort = (process as unknown as { parentPort?: { postMessage(m: unknown): void } }).parentPort;

const port = Number(process.env.BOSSINGYOURBOT_PORT ?? DEFAULT_BACKEND_PORT);
const staticDir = process.env.BOSSINGYOURBOT_STATIC_DIR || undefined;

const running = await startServer({ port, staticDir });
console.log(
  `[backend] listening on http://127.0.0.1:${running.port}${staticDir ? ` serving ${staticDir}` : ''}`,
);
parentPort?.postMessage({ type: 'ready', port: running.port } satisfies BackendReadyMessage);

const shutdown = () => void running.close().then(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
