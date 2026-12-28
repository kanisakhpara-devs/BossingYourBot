// Which gamepad button and which key works each control of an imported robot. The driver can change both.
import type { Control, PadButton } from '@bossingyourbot/protocol';
import { KEYMAP, type FtcGamepad } from './gamepad';

export interface Binding {
  button: PadButton;
  /** KeyboardEvent.code */
  key: string;
}
export type Bindings = Record<string, Binding>;

/** The key that stands in for each button; the first four are the keys the built-in robots use. */
export const DEFAULT_KEY: Record<PadButton, string> = {
  right_trigger: KEYMAP.intake,
  left_trigger: KEYMAP.outtake,
  right_bumper: KEYMAP.launch,
  left_bumper: KEYMAP.place,
  a: 'KeyV',
  b: 'KeyB',
  x: 'KeyX',
  y: 'KeyY',
  dpad_up: 'ArrowUp',
  dpad_down: 'ArrowDown',
  dpad_left: 'ArrowLeft',
  dpad_right: 'ArrowRight',
  left_stick_button: 'KeyN',
  right_stick_button: 'KeyT',
};

export const BUTTON_NAME: Record<PadButton, string> = {
  a: 'A',
  b: 'B',
  x: 'X',
  y: 'Y',
  left_bumper: 'LB',
  right_bumper: 'RB',
  left_trigger: 'LT',
  right_trigger: 'RT',
  dpad_up: 'D-pad ↑',
  dpad_down: 'D-pad ↓',
  dpad_left: 'D-pad ←',
  dpad_right: 'D-pad →',
  left_stick_button: 'Left stick',
  right_stick_button: 'Right stick',
};

const ARROWS: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export const keyName = (code: string) => ARROWS[code] ?? code.replace(/^(Key|Digit)/, '');

/** Keys that drive or work the app itself (App.tsx), so no mechanism can have them. */
const TAKEN = new Set([
  ...['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'],
  ...[
    'Digit1',
    'Digit2',
    'Digit3',
    'Digit4',
    'KeyO',
    'KeyG',
    'KeyH',
    'KeyR',
    'KeyM',
    'Escape',
    'Tab',
    'Enter',
  ],
]);
export const canBind = (code: string) => code !== '' && !TAKEN.has(code);

const down = (pad: FtcGamepad, b: PadButton) => {
  const v = pad[b];
  return typeof v === 'number' ? v > 0.5 : v;
};
export const buttonDown = (pad: FtcGamepad) =>
  (Object.keys(DEFAULT_KEY) as PadButton[]).find((b) => down(pad, b));

/** What the driver chose, over what the robot came with. */
export function bindingsFor(controls: Control[], saved: Partial<Bindings>): Bindings {
  return Object.fromEntries(
    controls.map((c) => [c.id, saved[c.id] ?? { button: c.button, key: DEFAULT_KEY[c.button] }]),
  );
}

/** Ids of the controls held down now. `pad` is the gamepad alone, without the keyboard's stand-ins. */
export function pressedControls(bindings: Bindings, pad: FtcGamepad, keys: ReadonlySet<string>): string[] {
  return Object.entries(bindings).flatMap(([id, b]) => (down(pad, b.button) || keys.has(b.key) ? [id] : []));
}

/**
 * pressedControls, but the press that puts a control on a button does not also work it: that only starts with the next
 * press.
 */
export function controlPresses() {
  let last: Bindings | undefined;
  const muted = new Set<string>();
  return (bindings: Bindings, pad: FtcGamepad, keys: ReadonlySet<string>): string[] => {
    const now = pressedControls(bindings, pad, keys);
    if (last && last !== bindings) {
      const before = pressedControls(last, pad, keys);
      for (const id of now) if (!before.includes(id)) muted.add(id);
    }
    last = bindings;
    for (const id of muted) if (!now.includes(id)) muted.delete(id);
    return now.filter((id) => !muted.has(id));
  };
}

const storeKey = (robotId: string) => `bossingyourbot.controls.${robotId}`;

export function loadBindings(robotId: string): Partial<Bindings> {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey(robotId)) ?? '{}') as Record<string, Binding>;
    return Object.fromEntries(
      Object.entries(saved).filter(([, b]) => b.button in DEFAULT_KEY && typeof b.key === 'string'),
    );
  } catch {
    return {}; // blocked or damaged storage: the robot's own controls
  }
}

/** Undefined puts the robot's own controls back. */
export function saveBindings(robotId: string, bindings: Partial<Bindings> | undefined) {
  try {
    if (bindings) localStorage.setItem(storeKey(robotId), JSON.stringify(bindings));
    else localStorage.removeItem(storeKey(robotId));
  } catch {
    // see above
  }
}
