import { expect, it } from 'vitest';
import { glideStep, isNotch } from './glide';

it('gets there in small steps, the same at any frame rate', () => {
  const run = (ms: number) => {
    let at = 0;
    for (let t = 0; t < 180; t += ms) at = glideStep(at, 120, ms);
    return at;
  };
  expect(glideStep(0, 120, 7)).toBeLessThan(12);
  expect(run(6)).toBeCloseTo(run(18), 5);
  let at = 0;
  for (let t = 0; t < 700; t += 7) at = glideStep(at, 120, 7);
  expect(at).toBe(120);
});

it('leaves a touchpad alone', () => {
  expect(isNotch({ deltaY: 100, wheelDeltaY: -120 })).toBe(true);
  expect(isNotch({ deltaY: -192, wheelDeltaY: 240 })).toBe(true);
  expect(isNotch({ deltaY: 7, wheelDeltaY: -21 })).toBe(false);
  expect(isNotch({ deltaY: 17, wheelDeltaY: -120 })).toBe(false);
  expect(isNotch({ deltaY: 60 })).toBe(false);
});
