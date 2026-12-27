import { expect, test } from 'vitest';
import { kitCost } from './kit.js';

test('a kit costs what it lists, with guesses kept apart', () => {
  const cost = kitCost({
    pricesRead: '2026-12-26',
    rupeesPerDollar: 90,
    problems: [],
    prints: [],
    buy: [
      { name: 'motor', count: 3, price: 50 },
      { name: 'screws', count: 2, price: 5, guess: true },
    ],
    make: [{ name: 'plate', count: 4, material: '6061-T6', by: 'laser', price: 30 }],
  });
  expect(cost).toEqual({ read: 150, guessed: 40, total: 190 });
});
