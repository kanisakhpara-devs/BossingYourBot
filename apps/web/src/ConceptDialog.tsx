import { useEffect, useRef } from 'react';

/** Shown every time someone opens a robot to build. */
export function ConceptDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="concept-title">
      <form method="dialog">
        <h2 id="concept-title">This bot is just a concept</h2>
        <p>
          BossBotix does not guarantee that these bots work or do what they are meant to. They are only
          concepts, and we have never built them in real life.
        </p>
        <div className="dialog-buttons">
          <button className="main-button">I understand</button>
        </div>
      </form>
    </dialog>
  );
}
