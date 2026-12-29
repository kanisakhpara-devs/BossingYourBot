import { expect, it } from 'vitest';
import { cityAnswered, shouldAskCity } from './city';

const store = (saved: Record<string, string>) => ({
  getItem: (k: string) => saved[k] ?? null,
  setItem: (k: string, v: string) => void (saved[k] = v),
});

it('asks a new install until it answers', () => {
  const s = store({});
  expect(shouldAskCity(s)).toBe(true);
  expect(shouldAskCity(s)).toBe(true);
  cityAnswered(s);
  expect(shouldAskCity(s)).toBe(false);
});

it('asks an install that 0.3.0 took as asked on the download page', () => {
  expect(shouldAskCity(store({ 'bossingyourbot.city': 'download page' }))).toBe(true);
});
