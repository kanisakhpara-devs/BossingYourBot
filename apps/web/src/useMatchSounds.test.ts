import { expect, it } from 'vitest';
import type { MatchState, Period } from '@bossingyourbot/physics';
import { cueBetween } from './useMatchSounds';

const at = (period: Period, clock: number) => ({ period, clock }) as MatchState;

it.each([
  [undefined, at('auto', 150), 'start'],
  [at('auto', 120.1), at('transition', 7.9), 'autoEnds'],
  [at('transition', 3.1), at('transition', 2.9), 'countdown'],
  [at('transition', 0.1), at('teleop', 119.9), 'teleop'],
  [at('teleop', 60.1), at('teleop', 59.9), 'lastMinute'],
  [at('teleop', 20.1), at('teleop', 19.9), 'last20'],
  [at('teleop', 0.1), at('settling', 0), 'end'],
  [at('teleop', 0.1), at('final', 0), 'end'],
  [at('settling', 0), at('final', 0), undefined],
  [at('teleop', 90.1), at('teleop', 89.9), undefined],
  [at('auto', 130), undefined, undefined],
] as const)('cue %#', (a, b, cue) => expect(cueBetween(a, b)).toBe(cue));
