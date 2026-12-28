// Electron shell. It owns the window and the backend process, nothing else: all app logic lives in
// the backend (Node) and the web UI, so the browser on localhost and the desktop app run the same code.
import { app, BrowserWindow, dialog, ipcMain, shell, utilityProcess, type UtilityProcess } from 'electron';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BACKEND_PORT, type BackendReadyMessage } from '@bossingyourbot/protocol';
import { Updates } from './updater.js';

const here = dirname(fileURLToPath(import.meta.url));
// The installed app has everything next to this file (scripts/bundle.mjs); in the repo it is spread over the packages.
const installed = app.isPackaged;
/** Built from the source with `npm run dev-app`, next to the released app: it never updates itself. */
const bossingDev = app.name === 'Bossing Dev';
const backendEntry = join(here, installed ? 'backend.js' : '../../../packages/backend/dist/index.js');
const webDist = join(here, installed ? 'web' : '../../web/dist');

/** Dev: UI comes from the Vite dev server, which proxies /api and /ws to the backend on its fixed port. */
const isProd = installed || process.env.BOSSINGYOURBOT_PROD === '1';
const DEV_URL = 'http://127.0.0.1:5173';
/** The browser part keeps the display settings per address, so the port should be the same every time. */
const APP_PORT = bossingDev ? 47822 : 47821;

let backend: UtilityProcess | undefined;

const updates =
  installed && !bossingDev
    ? new Updates((s) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('update:status', s)))
    : undefined;
ipcMain.handle('update:status', () => updates?.status);
ipcMain.handle('update:go', () => updates?.go());
ipcMain.handle('pick-folder', async () => {
  const [win] = BrowserWindow.getAllWindows();
  const picked = await dialog.showOpenDialog(win!, {
    title: 'Your FTC project',
    properties: ['openDirectory'],
  });
  return picked.filePaths[0];
});

function startBackend(port: number): Promise<number> {
  return new Promise((ok, fail) => {
    backend = utilityProcess.fork(backendEntry, [], {
      serviceName: 'BossingYourBot backend',
      stdio: 'inherit',
      env: {
        ...process.env,
        BOSSINGYOURBOT_PORT: String(port),
        BOSSINGYOURBOT_STATIC_DIR: isProd ? webDist : '',
        BOSSINGYOURBOT_DATA: join(app.getPath('userData'), 'team-code'),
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
  // dev uses the port Vite proxies to; if another program has the app's port, take any free one
  const port = isProd
    ? await startBackend(APP_PORT).catch(() => startBackend(0))
    : await startBackend(DEFAULT_BACKEND_PORT);
  const win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: bossingDev ? app.name : 'BossingYourBot',
    autoHideMenuBar: true,
    accentColor: '#06140E', // the title bar, which is otherwise whatever colour the computer uses
    backgroundColor: '#06140E', // BossBotix bg, avoids a white flash before the UI paints
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: join(here, 'preload.cjs'),
    },
  });
  if (bossingDev) win.on('page-title-updated', (e) => e.preventDefault()); // or the page puts BossingYourBot back
  const appUrl = isProd ? `http://127.0.0.1:${port}/` : DEV_URL;

  // The window only ever shows BossingYourBot. External links open in the user's normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(appUrl)) e.preventDefault();
  });

  await win.loadURL(appUrl);

  // Smoke test: BOSSINGYOURBOT_SMOKE_PNG=<file> saves a screenshot of the window after 3 s, then quits.
  const shot = process.env.BOSSINGYOURBOT_SMOKE_PNG;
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

// Windows shows no notifications without it; same as appId
app.setAppUserModelId(bossingDev ? 'com.bossbotix.bossingdev' : 'com.bossbotix.bossingyourbot');

// a second start brings the open window forward instead
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win?.isMinimized()) win.restore();
  win?.focus();
});

app
  .whenReady()
  .then(() => {
    // at the same time: the page shows "Loading" until both are done
    void updates?.check().catch((e: unknown) => console.error('[desktop] update check failed:', e));
    return createWindow();
  })
  .catch((err: unknown) => {
    const hint = isProd
      ? ''
      : `\n\nIn dev mode the backend uses port ${DEFAULT_BACKEND_PORT}. Is \`npm run dev\` (or another BossingYourBot) already running?`;
    console.error('[desktop] failed to start:', err);
    dialog.showErrorBox('BossingYourBot could not start', `${String(err)}${hint}`);
    app.exit(1);
  });

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => backend?.kill());
