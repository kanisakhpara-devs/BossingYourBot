import { expect, it } from 'vitest';
import { matchStep } from './teamCode';

const choice = { auto: 'Auto', teleop: 'Tele' };

it('takes a match from the auto to the TeleOp', () => {
  expect(matchStep('auto', { running: 'running', opMode: 'Auto' }, choice, false)).toBeUndefined();
  expect(matchStep('transition', { running: 'running', opMode: 'Auto' }, choice, false)).toBe('stop');
  expect(matchStep('transition', { running: 'stopping', opMode: 'Auto' }, choice, false)).toBeUndefined();
  expect(matchStep('transition', { running: 'no', opMode: 'Auto' }, choice, false)).toBe('init-teleop');
  expect(matchStep('transition', { running: 'waiting', opMode: 'Tele' }, choice, false)).toBeUndefined();
  expect(matchStep('teleop', { running: 'init', opMode: 'Tele' }, choice, false)).toBeUndefined();
  expect(matchStep('teleop', { running: 'waiting', opMode: 'Tele' }, choice, false)).toBe('start');
  expect(matchStep('teleop', { running: 'running', opMode: 'Tele' }, choice, false)).toBeUndefined();
  expect(matchStep('settling', { running: 'running', opMode: 'Tele' }, choice, false)).toBe('stop');
  expect(matchStep('final', { running: 'no', opMode: 'Tele' }, choice, false)).toBeUndefined();
});

it('does not bring a TeleOp back that stopped, or start one that was not picked', () => {
  expect(matchStep('teleop', { running: 'no', opMode: 'Tele' }, choice, true)).toBeUndefined();
  expect(matchStep('teleop', { running: 'no', opMode: 'Auto' }, { auto: 'Auto' }, false)).toBeUndefined();
});
