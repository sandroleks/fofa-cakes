import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isUntouchedSample, parseLegacy } from '../../src/import/legacy';
import { expectedCosts } from '../../src/import/preview';
import { messyJson, sampleJson } from '../helpers/fixtures';
import { legacyCosts } from '../helpers/legacyApp';

/** Oksana's real export. Git-ignored: it must never be committed. */
const PRIVATE_EXPORT = 'private/export.json';

function expectSameMoney(json: string) {
  const before = legacyCosts(json);
  const after = expectedCosts(parseLegacy(json));
  expect(after).toHaveLength(before.length);
  before.forEach((old, index) => {
    const now = after[index]!.cost;
    expect(now.ingredients).toBeCloseTo(old.cost.ingredientCost, 9);
    expect(now.extras).toBeCloseTo(old.cost.extrasCost, 9);
    expect(now.labour).toBeCloseTo(old.cost.labourCost, 9);
    expect(now.total).toBeCloseTo(old.cost.totalCost, 9);
    expect(now.suggestedPrice).toBeCloseTo(old.cost.price, 9);
    // A stored price of 0 € deliberately becomes "use the suggested price".
    const oldPrice = old.myPrice ? old.myPrice : old.cost.price;
    expect(now.price).toBeCloseTo(oldPrice, 9);
  });
}

describe('money stays the same', () => {
  it('for the sample data', () => expectSameMoney(sampleJson));
  it('for incomplete and odd data', () => expectSameMoney(messyJson));
  it.skipIf(!existsSync(PRIVATE_EXPORT))('for the real export', () =>
    expectSameMoney(readFileSync(PRIVATE_EXPORT, 'utf8')));
});

describe('parseLegacy', () => {
  const data = parseLegacy(messyJson);
  const cake = (id: string) => data.cakes.find((item) => item.legacyId === id)!;

  it('cleans settings', () => {
    expect(data.settings).toEqual({ hourlyRate: 13.5, box: 0, energy: 0.8, delivery: 0, markup: 75, menuTitle: 'Menu' });
  });

  it('keeps both rows when ids repeat', () => {
    expect(data.ingredients.map((item) => item.legacyId)).toEqual([
      'flour', 'milk', 'eggs', 'salt', 'flour#2', 'noprice', 'badprice', 'negprice',
    ]);
  });

  it('drops impossible dates but keeps the ingredient', () => {
    expect(data.ingredients.map((item) => item.checkedOn)).toEqual([
      '2026-07-18', null, null, null, null, null, null, null,
    ]);
  });

  it('repairs units the way the old app did', () => {
    expect(cake('scaled').lines[2]).toEqual({ ingredientLegacyId: 'eggs', amount: 4.481481481481482, unit: 'piece' });
  });

  it('fills gaps in a cake', () => {
    expect(cake('broken')).toMatchObject({ name: 'Untitled cake', type: 'cake', markup: 75, onMenu: true, tinCm: 18 });
    expect(cake('priced').tinCm).toBeNull();
  });

  it('lists everything she needs to complete', () => {
    expect(data.issues).toEqual([
      { where: 'Milk', message: 'The last-checked date was not a real date.' },
      { where: 'Salt', message: 'Enter the package amount.' },
      { where: 'No price', message: 'Enter the package price.' },
      { where: 'Bad price', message: 'Enter the package price.' },
      { where: 'Negative price', message: 'Enter the package price.' },
      { where: 'Free', message: 'There was no usable price, so it now uses the suggested price.' },
      { where: 'Untitled cake', message: 'An ingredient is missing. Choose one.' },
      { where: 'Untitled cake', message: 'Enter the amount of Flour.' },
      { where: 'Untitled cake', message: 'Enter the amount of Flour.' },
      { where: 'Typed price', message: 'There was no usable price, so it now uses the suggested price.' },
      { where: 'Minus price', message: 'There was no usable price, so it now uses the suggested price.' },
    ]);
  });

  const firstCake = (recipe: object) => parseLegacy(JSON.stringify({ recipes: [recipe] })).cakes[0]!;

  it('never cuts an emoji in half at a length limit', () => {
    const start = 'a'.repeat(159);
    expect(firstCake({ description: `${start}🍰 and more` }).description).toBe(`${start}🍰`);
    // An emoji made of several characters goes whole or not at all.
    expect(firstCake({ description: `${start}👩‍🍳` }).description).toBe(start);
    expect(firstCake({ weightLabel: `${'b'.repeat(39)}🍰🍰` }).weightLabel).toBe(`${'b'.repeat(39)}🍰`);
    const { settings } = parseLegacy(JSON.stringify({ recipes: [], settings: { menuTitle: `${'c'.repeat(39)}🍰🍰` } }));
    expect(settings.menuTitle).toBe(`${'c'.repeat(39)}🍰`);
  });

  it('removes characters the database refuses', () => {
    const odd = parseLegacy(JSON.stringify({
      ingredients: [{ id: 'i\u0000', name: 'Flo\u0000ur', note: 'half \ud83c', price: 1, amount: 1, unit: 'kg' }],
      recipes: [{ name: '\u0000', description: 'burnt\u0000 top', lines: [{ ingredientId: 'i\u0000', amount: 1, unit: 'g' }] }],
    }));
    expect(odd.ingredients[0]).toMatchObject({ legacyId: 'i', name: 'Flour', note: 'half \ufffd' });
    expect(odd.cakes[0]).toMatchObject({ name: 'Untitled cake', description: 'burnt top' });
    expect(odd.cakes[0]!.lines[0]!.ingredientLegacyId).toBe('i');
  });

  it('refuses files that are not backups', () => {
    expect(() => parseLegacy('hello')).toThrow('This is not a Fofa backup file.');
    expect(() => parseLegacy('{"a":1}')).toThrow('This file has no cakes or ingredients.');
    expect(() => parseLegacy('null')).toThrow('This file has no cakes or ingredients.');
  });
});

describe('isUntouchedSample', () => {
  it('recognises the examples and nothing else', () => {
    expect(isUntouchedSample(parseLegacy(sampleJson))).toBe(true);
    expect(isUntouchedSample(parseLegacy(sampleJson.replace('0.89', '0.99')))).toBe(false);
  });
});
