// Electron shell. It owns the window and the backend process, nothing else: all app logic lives in
// the backend (Node) and the web UI, so the browser on localhost and the desktop app run the same code.
import { app, BrowserWindow, dialog, shell, utilityProcess, type UtilityProcess } from 'electron';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BACKEND_PORT, type BackendReadyMessage } from '@simbot/protocol';

const here = dirname(fileURLToPath(import.meta.url));
// shortcut: paths assume the monorepo layout; the packaging milestone switches these to process.resourcesPath.
const backendEntry = join(here, '../../../packages/backend/dist/index.js');
const webDist = join(here, '../../web/dist');

/** Dev: UI comes from the Vite dev server, which proxies /api and /ws to the backend on its fixed port. */
const isProd = process.env.SIMBOT_PROD === '1';
const DEV_URL = 'http://127.0.0.1:5173';

let backend: UtilityProcess | undefined;

function startBackend(): Promise<number> {
  return new Promise((ok, fail) => {
    backend = utilityProcess.fork(backendEntry, [], {
      serviceName: 'SimBot backend',
      stdio: 'inherit',
      env: {
        ...process.env,
        // Prod picks a free port so two copies of SimBot never clash; dev uses the port Vite proxies to.
        SIMBOT_PORT: isProd ? '0' : String(DEFAULT_BACKEND_PORT),
        SIMBOT_STATIC_DIR: isProd ? webDist : '',
      },
    });
    const timer = setTimeout(() => fail(new Error('backend did not start within 10 s')), 10_000);
    backend.on('message', (m: BackendReadyMessage) => {
      if (m?.type === 'ready') {
        clearTimeout(timer);
        ok(m.port);
      }
    });
    backend.on('exit', (code) => {
      clearTimeout(timer);
      fail(new Error(`backend exited with code ${code}`));
    });
  });
}

async function createWindow(): Promise<void> {
  const port = await startBackend();
  const win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'SimBot',
    backgroundColor: '#0E1510', // BossBotix bg, avoids a white flash before the UI paints
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const appUrl = isProd ? `http://127.0.0.1:${port}/` : DEV_URL;

  // The window only ever shows SimBot. External links open in the user's normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(appUrl)) e.preventDefault();
  });

  await win.loadURL(appUrl);

  // Smoke test: SIMBOT_SMOKE_PNG=<file> saves a screenshot of the window after 3 s, then quits.
  const shot = process.env.SIMBOT_SMOKE_PNG;
  if (shot) {
    setTimeout(() => {
      void win.webContents
        .capturePage()
        .then((img) => writeFile(shot, img.toPNG()))
        .then(() => console.log(`[desktop] smoke screenshot saved to ${shot}`))
        .finally(() => app.quit());
    }, 3000);
  }
}

app
  .whenReady()
  .then(createWindow)
  .catch((err: unknown) => {
    const hint = isProd
      ? ''
      : `\n\nIn dev mode the backend uses port ${DEFAULT_BACKEND_PORT}. Is \`npm run dev\` (or another SimBot) already running?`;
    console.error('[desktop] failed to start:', err);
    dialog.showErrorBox('SimBot could not start', `${String(err)}${hint}`);
    app.exit(1);
  });

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => backend?.kill());
