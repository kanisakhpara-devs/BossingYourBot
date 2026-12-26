import { expect, it } from 'vitest';
import { cityAnswered, shouldAskCity } from './city';
import { SETTINGS_KEY } from './settings';

const store = (saved: Record<string, string>) => ({
  getItem: (k: string) => saved[k] ?? null,
  setItem: (k: string, v: string) => void (saved[k] = v),
});

it('asks someone who already had the app until they answer', () => {
  const s = store({ [SETTINGS_KEY]: '{}' });
  expect(shouldAskCity(s)).toBe(true);
  expect(shouldAskCity(s)).toBe(true);
  cityAnswered(s);
  expect(shouldAskCity(s)).toBe(false);
});

it('never asks a new install, which the download page asked already', () => {
  const s = store({});
  expect(shouldAskCity(s)).toBe(false);
  s.setItem(SETTINGS_KEY, '{}');
  expect(shouldAskCity(s)).toBe(false);
});
