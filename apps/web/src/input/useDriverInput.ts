import { useEffect, useRef, useState } from 'react';
import { driveCommand, fromKeyboard, fromStandardPad, merge, NEUTRAL, type FtcGamepad } from './gamepad';
import type { DriveCommand } from '@bossingyourbot/physics';
export type { FtcGamepad };

/** The gamepad and the keyboard apart, for robots whose driver chooses both (bindings.ts). */
export interface RawInput {
  pad: FtcGamepad;
  keys: ReadonlySet<string>;
}

/** Polls the first gamepad and the keyboard at 60 Hz and reports gamepad1 plus the drive command. */
export function useDriverInput(onDrive: (cmd: DriveCommand, pad: FtcGamepad, raw: RawInput) => void) {
  const keys = useRef(new Set<string>());
  const pad = useRef<FtcGamepad>(NEUTRAL);
  const raw = useRef<RawInput>({ pad: NEUTRAL, keys: keys.current });
  const [padName, setPadName] = useState<string | undefined>();
  const cb = useRef(onDrive);
  cb.current = onDrive;

  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLElement && e.target.closest('input,textarea,select');
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (!e.repeat) keys.current.add(e.code); // a repeat's first press went somewhere else, or was let go by blur()
      if (e.code === 'Space') e.preventDefault(); // Space launches; do not let it click a focused button
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear(); // never leave the robot driving after alt-tab
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    let lastName: string | undefined;
    const id = setInterval(() => {
      const gp = navigator.getGamepads?.().find((g) => g && g.connected && g.mapping === 'standard') ?? null;
      const name = gp?.id;
      if (name !== lastName) setPadName((lastName = name));
      raw.current = { pad: gp ? fromStandardPad(gp) : NEUTRAL, keys: keys.current };
      pad.current = merge(raw.current.pad, fromKeyboard(keys.current));
      cb.current(driveCommand(pad.current), pad.current, raw.current);
    }, 1000 / 60);
    return () => {
      clearInterval(id);
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
    };
  }, []);

  return { pad, raw, padName };
}
