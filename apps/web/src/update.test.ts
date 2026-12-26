import { expect, it } from 'vitest';
import type { UpdateStatus } from '@bossingyourbot/protocol';
import { describeUpdate } from './update';

it.each([
  [{ state: 'checking' }, undefined],
  [{ state: 'newest' }, 'Check again'],
  [{ state: 'failed' }, 'Try again'],
  [{ state: 'downloading', next: '0.3.0', percent: 40 }, undefined],
  [{ state: 'big', next: '0.3.0', megabytes: 119 }, 'Download 0.3.0 (119 MB)'],
  [{ state: 'ready', next: '0.3.0' }, 'Restart and update'],
] as [Omit<UpdateStatus, 'version'>, string | undefined][])('%o offers %s', (status, button) => {
  const said = describeUpdate({ version: '0.2.1', ...status });
  expect(said.button).toBe(button);
  expect(said.text).toContain('0.2.1');
  expect(said.text).not.toContain('undefined');
});
