import { useEffect, useRef, useState } from 'react';
import { driveCommand, fromKeyboard, fromStandardPad, merge, NEUTRAL, type FtcGamepad } from './gamepad';
import type { DriveCommand } from '@bossingyourbot/physics';
export type { FtcGamepad };

/** Polls the first gamepad and the keyboard at 60 Hz and reports gamepad1 plus the drive command. */
export function useDriverInput(onDrive: (cmd: DriveCommand, pad: FtcGamepad) => void) {
  const keys = useRef(new Set<string>());
  const pad = useRef<FtcGamepad>(NEUTRAL);
  const [padName, setPadName] = useState<string | undefined>();
  const cb = useRef(onDrive);
  cb.current = onDrive;

  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLElement && e.target.closest('input,textarea,select');
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      keys.current.add(e.code);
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
      pad.current = merge(gp ? fromStandardPad(gp) : NEUTRAL, fromKeyboard(keys.current));
      cb.current(driveCommand(pad.current), pad.current);
    }, 1000 / 60);
    return () => {
      clearInterval(id);
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
    };
  }, []);

  return { pad, padName };
}
