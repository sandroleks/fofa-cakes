import { describe, expect, it } from 'vitest';
import type { MenuFields } from '../../src/data/fields';
import type { Change } from '../../src/data/layers';
import type { Failure } from '../../src/data/outbox';
import { brokenReport, reportOf } from '../../src/data/reports';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Ingredient, type Settings } from '../../src/domain/types';

const flour: Ingredient = {
  id: 'flour', legacyId: null, name: 'Flour', price: 0.89, amount: 1, unit: 'kg', note: '', checkedOn: '2026-12-01', deletedAt: null,
};

/** The text with ordinary spaces. */
function report(change: Change, failure: Failure, name: string) {
  const made = reportOf({ id: '1', order: 1, at: '', name, change, failed: { ...failure, draft: false } });
  return { ...made, text: made.text.replace(/\s/g, ' ') };
}
const refused: Failure = { kind: 'refused', message: '' };
const price = (mine: Partial<Ingredient>, theirs?: Partial<Ingredient>) => {
  const item = { ...flour, ...mine };
  return report({ type: 'ingredient', item, from: flour }, theirs ? { kind: 'changed-elsewhere', theirs: { ...flour, ...theirs } } : refused, item.name).text;
};
const costs = (mine: Partial<Settings>, theirs?: Partial<Settings>) =>
  report({ type: 'settings', settings: { ...DEFAULT_SETTINGS, ...mine }, from: DEFAULT_SETTINGS },
    theirs ? { kind: 'changed-elsewhere', theirs: { ...DEFAULT_SETTINGS, ...theirs } } : refused, 'Settings').text;

describe('what a report is about', () => {
  const lemon = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake' };
  it.each<[string, Change, string | undefined]>([
    ['cake', { type: 'cake', cake: lemon }, 'lemon'],
    ['price', { type: 'cake', cake: lemon, was: { myPrice: null } }, 'lemon'],
    ['ingredient', { type: 'ingredient', item: flour, from: null }, 'flour'],
    ['settings', { type: 'settings', settings: DEFAULT_SETTINGS, from: DEFAULT_SETTINGS }, undefined],
    ['remove', { type: 'remove', kind: 'ingredients', id: 'flour', from: flour }, 'flour'],
    ['restore', { type: 'restore', kind: 'cakes', id: 'lemon' }, 'lemon'],
  ])('is said apart from the text: %s', (what, change, about) => {
    expect(report(change, refused, 'Name')).toMatchObject({ what, ...(about && { about }) });
    expect(report(change, refused, 'Name').about).toBe(about);
  });

  it('with the price, when it is only that', () => {
    expect(report({ type: 'cake', cake: { ...lemon, myPrice: 66 }, was: { myPrice: null } }, refused, 'Name')).toMatchObject({ what: 'price', price: 66 });
    expect(report({ type: 'cake', cake: { ...lemon, myPrice: 66 } }, refused, 'Name')).not.toHaveProperty('price');
  });

  it('also for what can’t be read any more', () => {
    expect(brokenReport('1', 'Lemon cake', 'lemon')).toMatchObject({ what: 'unreadable', about: 'lemon', draftOf: 'lemon' });
    expect(brokenReport('1', undefined).about).toBeUndefined();
  });
});

describe('a refused change says what she would lose', () => {
  it.each([
    [{ price: 0.99, checkedOn: '2026-12-22' }, 'Couldn’t save your change to Flour. Yours was 0,99 €.'],
    [{ amount: 500, unit: 'g' as const }, 'Couldn’t save your change to Flour. Yours was 500 g.'],
    [{ name: 'Rye flour' }, 'Couldn’t save your change to Flour. Yours was “Rye flour”.'],
    [{ note: 'From the mill' }, 'Couldn’t save your change to Flour. Yours was “From the mill”.'],
    [{ note: '' , checkedOn: '2026-12-22' }, 'Couldn’t save your change to Flour. Yours was 22/12/2026.'],
    [{ price: 1.5, amount: 2 }, 'Couldn’t save your change to Flour. Yours: price 1,50 €, package 2 kg.'],
  ])('%j', (mine, text) => {
    expect(price(mine)).toBe(text);
  });

  it('for a new ingredient', () => {
    expect(report({ type: 'ingredient', item: { ...flour, name: 'Butter', price: 9 }, from: null }, refused, 'Butter').text)
      .toBe('Couldn’t add Butter. Yours: price 9,00 €, package 1 kg.');
  });

  it('for the menu, where she can try again', () => {
    const lemon = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake' };
    const menu = (mine: MenuFields, was: MenuFields) => report({ type: 'cake', cake: { ...lemon, ...mine }, was }, refused, 'Lemon cake');
    expect(menu({ onMenu: true }, { onMenu: false })).toMatchObject({
      what: 'menu', about: 'lemon', text: 'Couldn’t put Lemon cake on the menu.', keepOpen: false, choice: { mine: 'Try again', theirs: 'Leave it' },
    });
    expect(menu({ onMenu: false }, { onMenu: true }).text).toBe('Couldn’t take Lemon cake off the menu.');
    expect(menu({ weightLabel: '1 kg', description: 'Fresh' }, { weightLabel: '', description: '' }).text)
      .toBe('Couldn’t save the text of Lemon cake. Yours: weight “1 kg”, description “Fresh”.');
  });

  it('for her usual costs', () => {
    expect(costs({ hourlyRate: 20 })).toBe('Couldn’t save your change to the hourly rate. Yours was 20,00 €.');
    expect(costs({ markup: 70, menuTitle: 'Cakes' }))
      .toBe('Couldn’t save your change to your usual costs. Yours: markup 70 %, menu title “Cakes”.');
  });
});

describe('a change made elsewhere shows both sides', () => {
  it.each([
    [{ price: 0.99 }, { price: 1.29 }, 'The price of Flour is now 1,29 €, changed on another device. Yours was 0,99 €.'],
    // The day it was checked changes with every price, and says nothing by itself.
    [{ price: 0.99, checkedOn: '2026-12-22' }, { price: 1.29, checkedOn: '2026-12-21' }, 'The price of Flour is now 1,29 €, changed on another device. Yours was 0,99 €.'],
    [{ amount: 500, unit: 'g' as const }, { amount: 2 }, 'The package of Flour is now 2 kg, changed on another device. Yours was 500 g.'],
    [{ note: 'Mill' }, { note: 'Shop' }, 'The note of Flour is now “Shop”, changed on another device. Yours was “Mill”.'],
    [{ note: 'Mill' }, { note: '' , price: 0.89, amount: null }, 'Flour was changed on another device. Now: package no amount, note empty. Yours: package 1 kg, note “Mill”.'],
    [{ name: 'Rye' }, { name: 'Wheat' }, 'The name of Flour is now “Wheat”, changed on another device. Yours was “Rye”.'],
    // Using hers would also put the old note back, so it is shown too.
    [{ price: 0.99 }, { note: 'Shop' }, 'Flour was changed on another device. Now: price 0,89 €, note “Shop”. Yours: price 0,99 €, note empty.'],
  ])('%j over %j', (mine, theirs, text) => {
    expect(price(mine, theirs)).toBe(text);
  });

  it('for her usual costs', () => {
    expect(costs({ box: 2 }, { box: 3 })).toBe('The box is now 3,00 €, changed on another device. Yours was 2,00 €.');
    expect(costs({ box: 2 }, { markup: 70 }))
      .toBe('Your usual costs were changed on another device. Now: box 1,50 €, markup 70 %. Yours: box 2,00 €, markup 60 %.');
  });

  it('for an ingredient deleted there', () => {
    const made = report({ type: 'ingredient', item: { ...flour, price: 0.99 }, from: flour },
      { kind: 'changed-elsewhere', theirs: { ...flour, deletedAt: '2026-12-22T10:00:00Z' } }, 'Flour');
    expect(made.text).toBe('Flour was deleted on another device. Yours was 0,99 €.');
    expect(made.choice).toEqual({ mine: 'Bring it back', theirs: 'Leave it deleted' });
  });

  it('keeps long lists and names short enough for the bar', () => {
    const { text } = report({
      type: 'settings', settings: { ...DEFAULT_SETTINGS, hourlyRate: 20, box: 2, energy: 3, markup: 70 }, from: DEFAULT_SETTINGS,
    }, { kind: 'changed-elsewhere', theirs: { ...DEFAULT_SETTINGS, delivery: 4 } }, 'Settings');
    expect(text).toBe('Your usual costs were changed on another device. Now: hourly rate 12,00 €, box 1,50 € and 3 more. Yours: hourly rate 20,00 €, box 2,00 € and 3 more.');
    expect(price({ name: 'x'.repeat(80) })).toBe(`Couldn’t save your change to Flour. Yours was “${'x'.repeat(39)}…”.`);
  });
});
