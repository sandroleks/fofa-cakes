import { describe, expect, it } from 'vitest';
import { cakesUsing, effectsOf } from '../../src/domain/effects';
import { costCake } from '../../src/domain/cost';
import { shownKeep } from '../../src/domain/price';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient } from '../../src/domain/types';

const item = (id: string, price: number, more: Partial<Ingredient> = {}): Ingredient => ({
  id, legacyId: null, name: id, price, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null, ...more,
});
const cake = (id: string, uses: string[], more: Partial<Cake> = {}): Cake => ({
  ...newCake(id, DEFAULT_SETTINGS), name: id, lines: uses.map((ingredientId) => ({ ingredientId, amount: 500, unit: 'g' })), ...more,
});
const pantry = [item('flour', 1), item('sugar', 2)];
const cakes = [
  cake('sponge', ['flour', 'sugar']), cake('hers', ['flour'], { myPrice: 40 }), cake('meringue', ['sugar']), cake('empty', []),
];
const effects = (after: Ingredient, of = cakes, before = pantry) => effectsOf(of, before, after, DEFAULT_SETTINGS);
const costOf = (one: Cake, items: Ingredient[]) => costCake(one, (id) => items.find((other) => other.id === id), DEFAULT_SETTINGS);

describe('effectsOf', () => {
  it('gives the price of each cake before and after, as costCake has it', () => {
    const after = item('flour', 3);
    const { prices, keeps, incomplete } = effects(after);
    expect(prices).toEqual([{
      cake: cakes[0], before: costOf(cakes[0]!, pantry).price, after: costOf(cakes[0]!, [after, pantry[1]!]).price,
    }]);
    expect(prices[0]!.after! - prices[0]!.before!).toBeCloseTo(1 * 1.6);
    expect(keeps).toEqual([{
      cake: cakes[1],
      before: shownKeep(40, costOf(cakes[1]!, pantry).total),
      after: shownKeep(40, costOf(cakes[1]!, [after]).total),
    }]);
    expect(incomplete).toEqual([]);
  });
  it('leaves out what looks the same', () => {
    expect(effects(item('flour', 1, { note: 'Lidl' }))).toEqual({ prices: [], keeps: [], incomplete: [] });
    expect(effects(item('flour', 1.0001))).toEqual({ prices: [], keeps: [], incomplete: [] });
    expect(effects(item('flour', 1, { amount: 1000, unit: 'g' }))).toEqual({ prices: [], keeps: [], incomplete: [] });
  });
  it('lists cakes that can’t be priced any more', () => {
    const found = effects(item('flour', 1, { amount: 4, unit: 'piece' }));
    expect(found).toEqual({ prices: [], keeps: [], incomplete: [cakes[0], cakes[1]] });
  });
  it('lists cakes that have a price at last', () => {
    const found = effects(item('flour', 1), cakes, [item('flour', 1, { amount: null }), pantry[1]!]);
    expect(found.prices).toEqual([{ cake: cakes[0], before: null, after: costOf(cakes[0]!, pantry).price }]);
    expect(found.keeps).toMatchObject([{ cake: cakes[1], before: null }]);
  });
  it('says nothing about a new ingredient', () => {
    expect(effects(item('salt', 1))).toEqual({ prices: [], keeps: [], incomplete: [] });
  });
});

describe('cakesUsing', () => {
  it('finds each cake once', () => {
    expect(cakesUsing([...cakes, cake('twice', ['flour', 'flour'])], 'flour').map(({ name }) => name)).toEqual(['sponge', 'hers', 'twice']);
  });
});
