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
