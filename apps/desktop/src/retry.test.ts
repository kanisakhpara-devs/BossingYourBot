import { expect, it } from 'vitest';
import { retry } from './retry.js';

const failing = (times: number) => {
  let calls = 0;
  return async () => {
    if (++calls <= times) throw new Error(`timeout ${calls}`);
    return calls;
  };
};

it('gets past two failures, and reports the last one if it never works', async () => {
  expect(await retry(failing(0), [0, 0])).toBe(1);
  expect(await retry(failing(2), [0, 0])).toBe(3);
  await expect(retry(failing(3), [0, 0])).rejects.toThrow('timeout 3');
});
