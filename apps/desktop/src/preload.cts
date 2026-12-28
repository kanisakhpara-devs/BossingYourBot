// The only things the page can ask of the desktop app. CommonJS, because a sandboxed preload cannot be a module.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- this is how TypeScript writes a CommonJS import
import electron = require('electron');
import type { DesktopBridge, UpdateStatus } from '@bossingyourbot/protocol' with {
  'resolution-mode': 'import',
};

const { contextBridge, ipcRenderer } = electron;
const bridge: DesktopBridge = {
  updateStatus: () => ipcRenderer.invoke('update:status') as Promise<UpdateStatus | undefined>,
  onUpdateStatus: (listener) =>
    void ipcRenderer.on('update:status', (_event, s: UpdateStatus) => listener(s)),
  pickFolder: () => ipcRenderer.invoke('pick-folder') as Promise<string | undefined>,
  update: () => ipcRenderer.invoke('update:go') as Promise<void>,
};
contextBridge.exposeInMainWorld('desktop', bridge);
