// The installed app's updates (apps/desktop/src/updater.ts), as the page shows them. A browser has none.
import { useEffect, useState } from 'react';
import type { DesktopBridge, UpdateStatus } from '@bossingyourbot/protocol';

const desktop = (globalThis as { desktop?: DesktopBridge }).desktop;

export function useUpdate(): UpdateStatus | undefined {
  const [status, setStatus] = useState<UpdateStatus>();
  useEffect(() => {
    desktop?.onUpdateStatus(setStatus);
    void desktop?.updateStatus().then((s) => setStatus((now) => now ?? s));
  }, []);
  return status;
}

/** What to tell the driver, and what the button does, if there is anything to press. */
export function describeUpdate({ version, state, next, percent, megabytes }: UpdateStatus): {
  text: string;
  button?: string;
} {
  const here = `Version ${version}`;
  switch (state) {
    case 'checking':
      return { text: `${here}. Checking for updates…` };
    case 'newest':
      return { text: `${here} is the newest.`, button: 'Check again' };
    case 'failed':
      return { text: `${here}. The update did not work. Check your internet.`, button: 'Try again' };
    case 'downloading':
      return { text: `Downloading version ${next}, ${percent ?? 0}% done. You have ${version}.` };
    case 'big':
      return {
        text: `Version ${next} is out. You have ${version}. This one needs the whole app.`,
        button: `Download ${next} (${megabytes} MB)`,
      };
    case 'ready':
      return { text: `Version ${next} is ready. You have ${version}.`, button: 'Restart and update' };
  }
}

export function Update({ status }: { status: UpdateStatus }) {
  const { text, button } = describeUpdate(status);
  const wanted = status.state === 'ready' || status.state === 'big';
  return (
    <div className="update">
      <p role="status">{text}</p>
      {button && (
        <button
          type="button"
          className={wanted ? 'update-now' : 'quiet'}
          onClick={() => void desktop?.update()}
        >
          {button}
        </button>
      )}
    </div>
  );
}
