import { describe, expect, it } from 'vitest';
import { driveCommand, fromKeyboard, fromStandardPad, merge, NEUTRAL } from './gamepad';

const pad = (axes: number[], pressed: number[] = [], values: Record<number, number> = {}) => ({
  mapping: 'standard',
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? 0 })),
});

describe('gamepad mapping', () => {
  it('keeps the FTC sign: stick up is negative y, and drives forward', () => {
    const g = fromStandardPad(pad([0, -1, 0, 0]));
    expect(g.left_stick_y).toBe(-1);
    expect(driveCommand(g)).toEqual({ forward: 1, left: -0, turn: -0 });
  });
  it('maps standard buttons and analog triggers', () => {
    const g = fromStandardPad(pad([0, 0, 0, 0], [0, 3, 5, 12, 16], { 7: 0.6 }));
    expect([g.a, g.y, g.right_bumper, g.dpad_up, g.guide, g.b]).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(g.right_trigger).toBeCloseTo(0.6);
  });
  it('applies a deadzone to stick drift', () => {
    expect(fromStandardPad(pad([0.03, -0.04, 0.02, 0])).left_stick_x).toBe(0);
  });
  it('keyboard WASD/QE acts like the sticks', () => {
    const g = fromKeyboard(new Set(['KeyW', 'KeyA', 'KeyE']));
    expect(driveCommand(g)).toEqual({ forward: 1, left: 1, turn: -1 });
  });
  it('either Shift key drives slowly', () => {
    for (const shift of ['ShiftLeft', 'ShiftRight'])
      expect(driveCommand(fromKeyboard(new Set(['KeyW', shift]))).forward).toBeCloseTo(0.4);
  });
  it('merge takes the larger stick and ORs buttons', () => {
    const m = merge({ ...NEUTRAL, left_stick_x: 0.2, a: true }, { ...NEUTRAL, left_stick_x: -0.9 });
    expect(m.left_stick_x).toBe(-0.9);
    expect(m.a).toBe(true);
  });
});
