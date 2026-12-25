// Keeps the installed app up to date from its GitHub releases. It checks at every start, downloads only the parts of the
// installer that changed since the installed version (electron-updater's block maps), and installs when the app closes, so
// a match is never interrupted.
import { Notification } from 'electron';
import electronUpdater from 'electron-updater';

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

const tell = (title: string, body: string, onClick?: () => void) => {
  const n = new Notification({ title, body });
  if (onClick) n.on('click', onClick);
  n.show();
};

export async function checkForUpdates(): Promise<void> {
  const updater = new PatchUpdater();
  updater.logger = console;
  updater.autoDownload = false;
  updater.on('error', () => {}); // already logged; without a listener it would crash the app
  updater.on('update-downloaded', ({ version }) =>
    tell(`BossingYourBot ${version} is ready`, 'It installs by itself when you close the app.'),
  );
  // offline, or GitHub is down: the next start tries again
  const found = await updater.checkForUpdates().catch(() => null);
  if (!found?.isUpdateAvailable) return;
  await updater.downloadUpdate().catch((e: unknown) => {
    if (!(e instanceof FullDownloadNeeded)) return;
    const { version, files } = found.updateInfo;
    const size = files[0]?.size ? ` (${Math.round(files[0].size / 1e6)} MB)` : '';
    tell(
      `BossingYourBot ${version} is out`,
      `This update needs the whole app${size}. Click here to download it.`,
      () => {
        updater.allowFullDownload = true;
        void updater.downloadUpdate().catch(() => {});
      },
    );
  });
}
