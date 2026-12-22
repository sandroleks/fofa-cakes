import { describe, expect, it } from 'vitest';
import { costCake, unitCost, type CostInput } from '../../src/domain/cost';
import { eur, parseNumber } from '../../src/domain/format';
import type { Ingredient } from '../../src/domain/types';

const flour: Ingredient = {
  id: 'flour', legacyId: null, name: 'Flour', price: 2, amount: 1, unit: 'kg',
  note: '', checkedOn: null, deletedAt: null,
};
const lookup = (id: string) => (id === 'flour' ? flour : undefined);
const cake: CostInput = {
  lines: [{ ingredientId: 'flour', amount: 500, unit: 'g' }],
  box: 1, energy: 0.5, delivery: 0.5, labourHours: 2, markup: 50, myPrice: null,
};

describe('costCake', () => {
  it('adds up costs and suggests a price', () => {
    const cost = costCake(cake, lookup, { hourlyRate: 10 });
    expect(cost).toMatchObject({ ingredients: 1, extras: 2, labour: 20, total: 23, suggestedPrice: 34.5, price: 34.5, keep: 11.5 });
    expect(cost.problems).toEqual([]);
  });

  it('uses her price when she set one, and shows a loss as negative', () => {
    expect(costCake({ ...cake, myPrice: 20 }, lookup, { hourlyRate: 10 })).toMatchObject({
      suggestedPrice: 34.5, price: 20, keep: -3,
    });
  });

  it.each([
    ['no-ingredient', { ingredientId: null, amount: 1, unit: 'g' as const }],
    ['no-ingredient', { ingredientId: 'gone', amount: 1, unit: 'g' as const }],
    ['unit', { ingredientId: 'flour', amount: 1, unit: 'ml' as const }],
    ['no-amount', { ingredientId: 'flour', amount: null, unit: 'g' as const }],
  ])('reports %s instead of guessing', (problem, line) => {
    const cost = costCake({ ...cake, lines: [line] }, lookup, { hourlyRate: 10 });
    expect(cost.problems.map((item) => item.problem)).toEqual([problem]);
    expect(cost.ingredients).toBe(0);
  });

  it('has no unit cost without a package amount', () => {
    expect(unitCost({ ...flour, amount: null })).toBeNull();
    expect(unitCost(flour)).toBe(0.002);
  });
});

describe('numbers', () => {
  it('shows euros the Portuguese way', () => {
    expect(eur(64.886).replace(/\s/g, ' ')).toBe('64,89 €');
  });

  it.each([['1,5', 1.5], [' 2 ', 2], ['.5', 0.5], ['-3', -3], ['', null], ['-', null], ['1,2 kg', null], [null, null], [Infinity, null]])(
    'reads %j as %j',
    (input, expected) => expect(parseNumber(input)).toBe(expected),
  );
});
