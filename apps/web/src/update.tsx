// The installed app's updates (apps/desktop/src/updater.ts), as the page shows them. A browser has none.
import { useEffect, useRef, useState } from 'react';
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
      return { text: `${here}. Could not reach GitHub to update.`, button: 'Try again' };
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

let putOff = false; // until the app opens again

/** The new version and what changed in it, over the home page. */
export function UpdateDialog({ status }: { status: UpdateStatus }) {
  const [open, setOpen] = useState(!putOff);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open || dialog.current?.open) return;
    dialog.current?.showModal();
    dialog.current?.querySelector('button')?.focus(); // not the notes, which would get an outline
  }, [open]);
  if (!open) return null;

  const { text, button } = describeUpdate(status);
  return (
    <dialog
      ref={dialog}
      className="dialog update"
      aria-labelledby="update-title"
      onClose={() => {
        putOff = true;
        setOpen(false);
      }}
    >
      <form method="dialog">
        <h2 id="update-title">
          A new release is out <b>{status.next}</b>
        </h2>
        {status.notes && (
          <div className="update-notes" tabIndex={0} role="region" aria-label="Patch notes">
            {status.notes}
          </div>
        )}
        <p role="status">{text}</p>
        <div className="dialog-buttons">
          {button && (
            <button type="button" className="main-button" onClick={() => void desktop?.update()}>
              {button}
            </button>
          )}
          <button>Not now</button>
        </div>
        {status.state === 'ready' && (
          <p className="hint">If you choose Not now, it installs when you close the app.</p>
        )}
      </form>
    </dialog>
  );
}
