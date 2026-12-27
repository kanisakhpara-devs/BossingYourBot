import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cityAnswered, sendCity, shouldAskCity } from './city';

/** Runs before App first saves its settings, which is what tells an old install from a new one. */
function ask() {
  try {
    return shouldAskCity(localStorage);
  } catch {
    return false; // storage is blocked: it would ask at every start
  }
}

/** "Which city do you live in?", once, for people who had the app before the download page asked. */
export function CityDialog() {
  const [open, setOpen] = useState(ask);
  const [state, setState] = useState<'idle' | 'sending' | 'failed'>('idle');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  if (!open) return null;

  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const city = String(new FormData(e.currentTarget).get('city'));
    setState('sending');
    try {
      await sendCity(city);
      cityAnswered(localStorage);
      setOpen(false);
    } catch {
      setState('failed');
    }
  };
  // Escape, or closing after it failed to send, leaves no answer, so it asks again next time
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="city-title" onClose={() => setOpen(false)}>
      <form onSubmit={(e) => void send(e)}>
        <h2 id="city-title">Which city do you live in?</h2>
        <p>We put a pin on our outreach map at bossbotix.org for each city that uses BossingYourBot.</p>
        <label>
          City and country
          <input
            name="city"
            required
            minLength={2}
            maxLength={80}
            placeholder="Pune, India"
            autoComplete="off"
          />
        </label>
        {state === 'failed' && (
          <p role="alert">
            That did not send. Check your internet and try again, or close this and we will ask next time.
          </p>
        )}
        <div className="dialog-buttons">
          <button className="main-button" disabled={state === 'sending'}>
            {state === 'sending' ? 'Sending…' : 'Send'}
          </button>
          {state === 'failed' && (
            <button type="button" onClick={() => setOpen(false)}>
              Ask me next time
            </button>
          )}
        </div>
        <p className="hint">
          Your answer is completely anonymous. We are a student-made FTC team, and this is just so we can
          track our results.
        </p>
      </form>
    </dialog>
  );
}
