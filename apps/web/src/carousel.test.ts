import { expect, it } from 'vitest';
import { litAt, placeOf, pull, restAt, spring } from './carousel';

it('goes round both ways', () => {
  const all = (at: number) => [0, 1, 2, 3].map((i) => placeOf(i, at, 4));
  expect(all(0)).toEqual([0, 1, -2, -1]); // the last one stands above the first
  expect(all(3)).toEqual([1, -2, -1, 0]); // and the first one below the last
  expect(all(-1)).toEqual(all(3));
  expect(all(4007)).toEqual(all(3));
  expect(placeOf(0, 3.5, 4)).toBe(0.5);
});

it('comes to rest on one, a little easier in the way it was pushed', () => {
  expect([restAt(2.3, 5), restAt(2.3, -5), restAt(2.7, -5), restAt(2.1, 5)]).toEqual([3, 2, 2, 2]);
});

it('lingers at a robot and hurries between two', () => {
  expect(pull(3)).toBeCloseTo(3);
  expect(pull(3.1) - 3).toBeLessThan(0.01);
  expect(pull(3.5)).toBeCloseTo(3.5);
  expect([litAt(0), litAt(0.6), litAt(-1)]).toEqual([1, 0, 0]);
});

it('lands with a small bounce, the same on a slow computer', () => {
  const run = (ms: number) => {
    let [at, speed, most] = [0, 0, 0];
    for (let t = 0; t < 1200; t += ms) {
      [at, speed] = spring(at, speed, 1, ms);
      most = Math.max(most, at);
    }
    return { at, most };
  };
  expect(run(8).at).toBe(1);
  expect(run(8).most).toBeGreaterThan(1.02);
  expect(run(8).most).toBeLessThan(1.08);
  expect(run(40).most).toBeCloseTo(run(8).most, 1);
});
