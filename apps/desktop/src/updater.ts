// Keeps the installed app up to date from its GitHub releases. It checks at every start, downloads only the parts of the
// installer that changed since the installed version (electron-updater's block maps), and installs when the app closes, or
// when the driver presses the update button, so a match is never interrupted.
import { app, Notification } from 'electron';
import electronUpdater from 'electron-updater';
import type { UpdateStatus } from '@bossingyourbot/protocol';
import { retry } from './retry.js';

class PatchUpdater extends electronUpdater.NsisUpdater {
  allowFullDownload = false;

  /** electron-updater resolves to true when it could not patch, and would then quietly download the whole app. */
  protected override async differentialDownloadInstaller(
    ...args: Parameters<electronUpdater.NsisUpdater['differentialDownloadInstaller']>
  ): Promise<boolean> {
    const needsFull = await super.differentialDownloadInstaller(...args);
    if (needsFull && !this.allowFullDownload) throw new FullDownloadNeeded();
    return needsFull;
  }
}
class FullDownloadNeeded extends Error {}

const tell = (title: string, body: string) => new Notification({ title, body }).show();

export class Updates {
  private readonly updater = new PatchUpdater();
  status: UpdateStatus = { version: app.getVersion(), state: 'checking' };

  constructor(private readonly onChange: (s: UpdateStatus) => void) {
    this.updater.logger = console;
    this.updater.autoDownload = false;
    this.updater.on('error', () => {}); // already logged; without a listener it would crash the app
    this.updater.on('download-progress', ({ percent }) => this.set({ percent: Math.floor(percent) }));
    this.updater.on('update-downloaded', ({ version }) => {
      this.set({ state: 'ready', next: version });
      tell(
        `BossingYourBot ${version} is ready`,
        'It installs when you close the app, or press Restart and update.',
      );
    });
  }

  private set(s: Partial<UpdateStatus>) {
    this.status = { ...this.status, ...s };
    this.onChange(this.status);
  }

  async check(): Promise<void> {
    this.set({ state: 'checking' });
    const found = await retry(() => this.updater.checkForUpdates()).catch(() => null);
    if (!found) return this.set({ state: 'failed' }); // offline, or GitHub is down
    if (!found.isUpdateAvailable) return this.set({ state: 'newest' });
    const { version, files, releaseNotes } = found.updateInfo;
    // a release without patch-notes.txt gets GitHub's own notes here, which are HTML
    const notes =
      typeof releaseNotes === 'string' && releaseNotes.startsWith('BossingYourBot ')
        ? releaseNotes.split(/\r?\n/).slice(1).join('\n').trim()
        : undefined;
    this.set({ next: version, notes, megabytes: Math.round((files[0]?.size ?? 0) / 1e6) });
    await this.download();
  }

  private async download() {
    this.set({ state: 'downloading', percent: 0 });
    try {
      // a patch that fails looks the same for a dropped connection as for a real mismatch, so try it again first
      await retry(() => this.updater.downloadUpdate());
    } catch (e) {
      const big = e instanceof FullDownloadNeeded;
      this.set({ state: big ? 'big' : 'failed' });
      if (big) tell(`BossingYourBot ${this.status.next} is out`, 'Go to the home page to download it.');
    }
  }

  /** The update button. */
  async go(): Promise<void> {
    const { state } = this.status;
    if (state === 'ready')
      this.updater.quitAndInstall(true, true); // no installer window, and open again after
    else if (state === 'big') {
      this.updater.allowFullDownload = true;
      await this.download();
    } else if (state === 'failed' || state === 'newest') await this.check();
  }
}
