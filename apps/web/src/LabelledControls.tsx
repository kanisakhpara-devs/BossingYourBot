import { useEffect, useRef, useState, type RefObject } from 'react';
import type { LabelledState } from '@bossingyourbot/physics';
import type { Control } from '@bossingyourbot/protocol';
import { BUTTON_NAME, buttonDown, canBind, keyName, type Binding, type Bindings } from './input/bindings';
import type { RawInput } from './input/useDriverInput';

/** The mechanisms of an imported robot, each on a button the driver can change. */
export function LabelledControls(props: {
  controls: Control[];
  bindings: Bindings;
  onBind: (id: string, binding: Binding) => void;
  onReset: () => void;
  rawRef: RefObject<RawInput>;
  gamepad: boolean;
  state?: LabelledState;
}) {
  const { controls, bindings, rawRef, gamepad } = props;
  const [changing, setChanging] = useState<string>();
  const [taken, setTaken] = useState(false);
  const bind = useRef(props.onBind);
  useEffect(() => {
    bind.current = props.onBind;
  });
  const current = changing ? bindings[changing] : undefined;

  useEffect(() => {
    if (!changing || !current) return;
    const done = (b: Partial<Binding>) => {
      bind.current(changing, { ...current, ...b });
      setChanging(undefined);
    };
    const key = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation(); // or the key would also drive, or change the camera
      if (e.code === 'Escape') return setChanging(undefined);
      if (canBind(e.code)) done({ key: e.code });
      else setTaken(true);
    };
    addEventListener('keydown', key, true);
    let released = false; // a button that was already down does not count
    const id = setInterval(() => {
      const button = buttonDown(rawRef.current.pad);
      if (!button) released = true;
      else if (released) done({ button });
    }, 30);
    return () => {
      removeEventListener('keydown', key, true);
      clearInterval(id);
    };
  }, [changing, current, rawRef]);

  if (!controls.length)
    return <p className="hint drive-only">You can only drive this robot. Its mechanisms are not set up.</p>;
  return (
    <section className="actions labelled" aria-label="Mechanism controls">
      {controls.map((c) => {
        const b = bindings[c.id]!;
        const on = props.state?.on.includes(c.id);
        return (
          <button
            key={c.id}
            type="button"
            className={on ? 'action live' : 'action'}
            title="Click, then press another key or gamepad button"
            onClick={(e) => {
              e.currentTarget.blur(); // or Space would press it again while driving
              setTaken(false);
              setChanging(changing === c.id ? undefined : c.id);
            }}
          >
            <kbd className={on ? 'key key-on key-wide' : 'key key-wide'}>
              {changing === c.id ? '…' : gamepad ? BUTTON_NAME[b.button] : keyName(b.key)}
            </kbd>
            {c.name}
          </button>
        );
      })}
      <p className="hint" role="status">
        {changing
          ? taken
            ? 'That key drives or works the app. Press another one, or Esc to cancel.'
            : 'Press a key or a gamepad button. Esc cancels.'
          : props.state?.held
            ? `Holding ${props.state.held}${props.state.nectar ? `, ${props.state.nectar} NECTAR` : ''}`
            : 'Click a control to change its button.'}
      </p>
      <button type="button" onClick={props.onReset}>
        Reset controls
      </button>
    </section>
  );
}
