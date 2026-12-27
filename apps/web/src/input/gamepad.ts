// Turns a browser Gamepad (standard mapping) or the keyboard into the fields FTC code reads from gamepad1.
// Sign convention matches the FTC SDK: pushing a stick up gives a NEGATIVE y.

export interface FtcGamepad {
  left_stick_x: number;
  left_stick_y: number;
  right_stick_x: number;
  right_stick_y: number;
  left_trigger: number;
  right_trigger: number;
  a: boolean;
  b: boolean;
  x: boolean;
  y: boolean;
  left_bumper: boolean;
  right_bumper: boolean;
  back: boolean;
  start: boolean;
  guide: boolean;
  left_stick_button: boolean;
  right_stick_button: boolean;
  dpad_up: boolean;
  dpad_down: boolean;
  dpad_left: boolean;
  dpad_right: boolean;
}

export const NEUTRAL: FtcGamepad = {
  left_stick_x: 0,
  left_stick_y: 0,
  right_stick_x: 0,
  right_stick_y: 0,
  left_trigger: 0,
  right_trigger: 0,
  a: false,
  b: false,
  x: false,
  y: false,
  left_bumper: false,
  right_bumper: false,
  back: false,
  start: false,
  guide: false,
  left_stick_button: false,
  right_stick_button: false,
  dpad_up: false,
  dpad_down: false,
  dpad_left: false,
  dpad_right: false,
};

export const DEADZONE = 0.05;
const dz = (v: number | undefined) => (v === undefined || Math.abs(v) < DEADZONE ? 0 : v);

/** The parts of the Gamepad API we use, so tests can pass plain objects. */
export interface PadLike {
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

/** W3C "standard" mapping: https://w3c.github.io/gamepad/#remapping */
export function fromStandardPad(p: PadLike): FtcGamepad {
  const btn = (i: number) => p.buttons[i]?.pressed ?? false;
  return {
    left_stick_x: dz(p.axes[0]),
    left_stick_y: dz(p.axes[1]),
    right_stick_x: dz(p.axes[2]),
    right_stick_y: dz(p.axes[3]),
    left_trigger: p.buttons[6]?.value ?? 0,
    right_trigger: p.buttons[7]?.value ?? 0,
    a: btn(0),
    b: btn(1),
    x: btn(2),
    y: btn(3),
    left_bumper: btn(4),
    right_bumper: btn(5),
    back: btn(8),
    start: btn(9),
    left_stick_button: btn(10),
    right_stick_button: btn(11),
    dpad_up: btn(12),
    dpad_down: btn(13),
    dpad_left: btn(14),
    dpad_right: btn(15),
    guide: btn(16),
  };
}

/** Keyboard stand-in for gamepad1. Keys are KeyboardEvent.code values. */
export const KEYMAP = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  turnLeft: 'KeyQ',
  turnRight: 'KeyE',
  slow: ['ShiftLeft', 'ShiftRight'],
  /** right trigger: intake (goBILDA TeleOp) */
  intake: 'KeyJ',
  /** left trigger: outtake */
  outtake: 'KeyK',
  /** right bumper: spin up the launcher, feed when at speed */
  launch: 'Space',
  /** left bumper: place in the nearest FLOWER (Concept Bots 1 and 3) */
  place: 'KeyL',
} as const;

export function fromKeyboard(keys: ReadonlySet<string>): FtcGamepad {
  const k = (c: string) => (keys.has(c) ? 1 : 0);
  const scale = KEYMAP.slow.some((c) => keys.has(c)) ? 0.4 : 1;
  return {
    ...NEUTRAL,
    left_stick_x: (k(KEYMAP.right) - k(KEYMAP.left)) * scale,
    left_stick_y: (k(KEYMAP.back) - k(KEYMAP.forward)) * scale,
    right_stick_x: (k(KEYMAP.turnRight) - k(KEYMAP.turnLeft)) * scale,
    right_trigger: k(KEYMAP.intake),
    left_trigger: k(KEYMAP.outtake),
    right_bumper: keys.has(KEYMAP.launch),
    left_bumper: keys.has(KEYMAP.place),
  };
}

/** Sticks: whichever source is pushed further wins. Buttons: either source. */
export function merge(a: FtcGamepad, b: FtcGamepad): FtcGamepad {
  const out = { ...a } as Record<keyof FtcGamepad, number | boolean>;
  for (const key of Object.keys(a) as (keyof FtcGamepad)[]) {
    const va = a[key];
    const vb = b[key];
    out[key] =
      typeof va === 'number' ? (Math.abs(vb as number) > Math.abs(va) ? vb : va) : va || (vb as boolean);
  }
  return out as unknown as FtcGamepad;
}

/** Built-in driving: the usual FTC mecanum TeleOp mapping (left stick moves, right stick X turns). */
export function driveCommand(g: FtcGamepad) {
  return { forward: -g.left_stick_y, left: -g.left_stick_x, turn: -g.right_stick_x };
}
