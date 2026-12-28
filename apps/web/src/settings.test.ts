import { expect, it } from 'vitest';
import { parseSettings } from './settings';

it.each([
  [null, 'bossbotix', undefined],
  ['{"theme":"paper","graphics":"low"}', 'paper', 'low'],
  ['{"theme":"gone","graphics":"ultra"}', 'bossbotix', undefined],
  ['not json', 'bossbotix', undefined],
  ['null', 'bossbotix', undefined],
] as const)('%s', (text, theme, graphics) => {
  const s = parseSettings(text);
  expect([s.theme.id, s.graphics]).toEqual([theme, graphics]);
});

it('remembers the robot, and ignores a damaged one', () => {
  expect(parseSettings('{"robot":"concept-bot-1"}').robot).toBe('concept-bot-1');
  expect(parseSettings('{"robot":7}').robot).toBeUndefined();
});

it('remembers the sound and camera, and ignores damaged ones', () => {
  expect(parseSettings('{"sound":"off","camera":"driver"}')).toMatchObject({
    sound: 'off',
    camera: 'driver',
  });
  expect(parseSettings('{"sound":"loud","camera":3}')).toMatchObject({ sound: 'normal', camera: 'chase' });
});
