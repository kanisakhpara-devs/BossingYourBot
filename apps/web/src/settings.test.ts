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
