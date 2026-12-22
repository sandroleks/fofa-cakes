import { expect, it } from 'vitest';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS } from '../../src/domain/types';
import { effectsOfRate } from '../../src/domain/rate';

const cake = { ...newCake('c', DEFAULT_SETTINGS), name: 'Suggested', box: 0, energy: 0, labourHours: 2, markup: 50 };
const lookup = () => undefined;

it('lists the new prices, and what she keeps where the price is her own', () => {
  const own = { ...cake, id: 'own', name: 'Own', myPrice: 30 };
  const { prices, keeps, incomplete } = effectsOfRate([cake, own], lookup, 10, 20);
  expect(prices).toEqual([{ cake, before: 30, after: 60 }]);
  expect(keeps).toEqual([{ cake: own, before: 10, after: -10 }]);
  expect(incomplete).toEqual([]);
});

it('leaves out cakes without hours, cakes without a price, and changes too small to see', () => {
  const none = { ...cake, labourHours: 0 };
  const gap = { ...cake, lines: [{ ingredientId: null, amount: 1, unit: 'g' as const }] };
  expect(effectsOfRate([none, gap], lookup, 10, 20)).toEqual({ prices: [], keeps: [], incomplete: [] });
  expect(effectsOfRate([cake], lookup, 10, 10.0001).prices).toEqual([]);
});
