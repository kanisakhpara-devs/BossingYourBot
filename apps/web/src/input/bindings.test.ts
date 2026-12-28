import { expect, it } from 'vitest';
import { controlPresses, type Bindings } from './bindings';
import { NEUTRAL } from './gamepad';

it('does not work a control with the press that put it on that button', () => {
  const presses = controlPresses();
  const claw = (button: 'a' | 'y'): Bindings => ({ claw: { button, key: 'KeyV' } });
  const [onY, onA] = [claw('y'), claw('a')];
  const none = new Set<string>();
  const a = { ...NEUTRAL, a: true };
  expect(presses(onY, { ...NEUTRAL, y: true }, none)).toEqual(['claw']);
  expect(presses(onY, a, none)).toEqual([]);
  expect(presses(onA, a, none)).toEqual([]); // just set to A, and A is still down
  expect(presses(onA, a, none)).toEqual([]);
  expect(presses(onA, NEUTRAL, none)).toEqual([]);
  expect(presses(onA, a, none)).toEqual(['claw']);
  expect(presses(onA, NEUTRAL, new Set(['KeyV']))).toEqual(['claw']);
});
