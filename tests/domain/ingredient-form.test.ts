// The rules of the ingredient form (src/screens/Pantry/rules.ts).
import { describe, expect, it } from 'vitest';
import type { Ingredient } from '../../src/domain/types';
import {
  asChangeOf, begin, begunFrom, change, chooseUnit, errorsOf, isOddPrice, isUnsaved, see, typeAmount, valuesOf, withPackage, type FormStart, type Typed,
} from '../../src/screens/Pantry/rules';

const TODAY = '2026-12-22';
const flour: Ingredient = {
  id: 'flour', legacyId: null, name: 'Flour', price: 0.89, amount: 1, unit: 'kg', note: 'Continente', checkedOn: '2026-07-18', deletedAt: null,
};
const typed = (start: FormStart, stored?: Ingredient) => begin(start, stored);
const values = (now: Typed, stored?: Ingredient) => valuesOf(now, stored, TODAY);

describe('a new ingredient', () => {
  it('takes the package from the name it starts with', () => {
    expect(values(typed({ name: 'farinha 1 kg' }))).toEqual({
      name: 'farinha 1 kg', price: null, amount: 1, unit: 'kg', note: '', checkedOn: TODAY,
    });
  });
  it('has no unit while it isn’t clear, and then asks for one', () => {
    const five = typeAmount(typed({ name: 'Fermento', price: 0.45 }), undefined, 5, true, '5');
    expect(values(five).unit).toBeNull();
    expect(errorsOf(values(five))).toEqual({ unit: 'Choose a unit for the package.' });
    expect(errorsOf(values(chooseUnit(five, undefined, 'g')))).toEqual({});
  });
  it('never has a unit from what the ingredient is', () => {
    for (const name of ['Farinha', 'Leite', 'Ovos', 'Açúcar em pó']) {
      for (const amount of [1, 12, 500]) expect(values(typeAmount(typed({ name }), undefined, amount, true, String(amount))).unit).toBeNull();
    }
  });
  it('asks for the amount before the unit', () => {
    expect(errorsOf(values(typed({})))).toEqual({
      name: 'Enter a name.', price: 'Enter what you paid.', amount: 'Enter the package amount.',
    });
  });
  it('never replaces what she typed or chose', () => {
    const amount = change(typeAmount(typed({}), undefined, 2, true, '2'), undefined, { name: 'Sugar 500 g' });
    expect(values(withPackage(amount, undefined))).toMatchObject({ amount: 2, unit: null });
    const unit = change(chooseUnit(typed({}), undefined, 'kg'), undefined, { name: 'Sugar 500 g' });
    expect(values(withPackage(unit, undefined))).toMatchObject({ amount: null, unit: 'kg' });
  });
  const rename = (now: Typed, name: string) => withPackage(change(now, undefined, { name }), undefined);
  it('corrects what it filled in, and takes it back when the name means something else', () => {
    const first = typed({ name: 'Leite 1 L' });
    expect(values(rename(first, 'Leite 1 L x 6'))).toMatchObject({ amount: 6, unit: 'L' });
    expect(values(rename(first, 'Leite 1 L 6'))).toMatchObject({ amount: null, unit: null });
    expect(values(rename(first, 'Fermento'))).toMatchObject({ amount: null, unit: null });
    expect(values(rename(first, 'Leite de coco'))).toMatchObject({ amount: null, unit: null });
    // The same milk, with a shorter name.
    const shorter = rename(first, 'Leite');
    expect(values(shorter)).toMatchObject({ amount: 1, unit: 'L' });
    expect(values(rename(shorter, 'Fermento'))).toMatchObject({ amount: null, unit: null });
    // Straight on to a name with a package of its own.
    expect(values(rename(first, 'Fermento 500 g'))).toMatchObject({ amount: 500, unit: 'g' });
  });
  it('takes back only its own part', () => {
    const amount = typeAmount(typed({ name: 'Farinha 1 kg' }), undefined, 5, true, '5');
    expect(values(amount)).toMatchObject({ amount: 5, unit: 'kg' });
    expect(values(rename(amount, 'Fermento'))).toMatchObject({ amount: 5, unit: null });
    expect(values(rename(amount, 'Fermento 11 g'))).toMatchObject({ amount: 5, unit: null });
    const unit = chooseUnit(typed({ name: 'Farinha 1 kg' }), undefined, 'g');
    expect(values(rename(unit, 'Fermento'))).toMatchObject({ amount: null, unit: 'g' });
  });
  it('still knows what came from the name when a closed form is given back', () => {
    const { mine, fromName } = rename(typed({ name: 'Leite 1 L' }), 'Leite');
    const back = typed({ ...mine as Partial<Ingredient>, fromName });
    expect(back.fromName).toMatchObject({ amount: true, unit: true });
    expect(values(rename(back, 'Fermento'))).toMatchObject({ amount: null, unit: null });
  });
  it('is nothing to lose with only the shop from the one before', () => {
    expect(isUnsaved(typed({ note: 'Lidl' }), undefined)).toBe(false);
    expect(isUnsaved(typed({ name: 'Mel' }), undefined)).toBe(true);
  });
});

describe('“1.000”', () => {
  const dotted = (start: Partial<Ingredient> = {}) => typeAmount(typed(start), undefined, 1, true, '1.000');
  it('is a thousand grams, whichever comes first', () => {
    expect(values(chooseUnit(dotted(), undefined, 'g'))).toMatchObject({ amount: 1000, unit: 'g' });
    const chosen = chooseUnit(typed({}), undefined, 'ml');
    expect(values(typeAmount(chosen, undefined, 1, true, '1.000'))).toMatchObject({ amount: 1000, unit: 'ml' });
  });
  it('is one kilo, and no unit is taken for granted', () => {
    expect(values(dotted()).unit).toBeNull();
    expect(values(chooseUnit(dotted(), undefined, 'kg'))).toMatchObject({ amount: 1, unit: 'kg' });
  });
  it('is not a thousand when it starts with a zero or has a comma', () => {
    const grams = chooseUnit(typed({}), undefined, 'g');
    expect(values(typeAmount(grams, undefined, 0.25, true, '0.250')).amount).toBe(0.25);
    expect(values(typeAmount(grams, undefined, 1, true, '1,000')).amount).toBe(1);
  });
  it('counts pieces too', () => expect(values(chooseUnit(dotted(), undefined, 'piece'))).toMatchObject({ amount: 1000, unit: 'piece' }));
});

describe('isOddPrice', () => {
  const odd = (price: number, amount: number, unit: Ingredient['unit']) => isOddPrice({ price, amount, unit });
  it('looks at a kilo or a litre', () => {
    expect(odd(0.45, 5, 'kg')).toBe(true);
    expect(odd(4, 10, 'g')).toBe(true);
    expect(odd(0.89, 1, 'g')).toBe(true);
    expect(odd(0.2, 1, 'kg')).toBe(false);
    expect(odd(300, 1000, 'ml')).toBe(false);
    expect(odd(0.45, 50, 'g')).toBe(false);
  });
  it('looks at a piece', () => {
    expect(odd(1, 100, 'piece')).toBe(true);
    expect(odd(2, 100, 'piece')).toBe(false);
    expect(odd(20, 1, 'piece')).toBe(false);
    expect(odd(21, 1, 'piece')).toBe(true);
  });
  it('has no opinion while something is missing', () => {
    expect(isOddPrice({ price: null, amount: 1, unit: 'kg' })).toBe(false);
    expect(isOddPrice({ price: 1, amount: null, unit: 'kg' })).toBe(false);
    expect(isOddPrice({ price: 1, amount: 1, unit: null })).toBe(false);
  });
});

describe('an ingredient she has', () => {
  it('follows what is stored where she hasn’t typed', () => {
    const now = change(typed({ id: 'flour' }, flour), flour, { note: 'Lidl' });
    const theirs = { ...flour, price: 1.29 };
    expect(values(now, theirs)).toMatchObject({ price: 1.29, note: 'Lidl' });
    // So only the shop counts as hers.
    expect(begunFrom(now, theirs)).toEqual(theirs);
  });
  it('starts from what she saw when she began to type', () => {
    const now = change(typed({ id: 'flour' }, flour), flour, { price: 0.99 });
    expect(begunFrom(now, { ...flour, price: 1.29 })).toEqual(flour);
    // The new price was there already when she typed: she has seen it.
    const seen = change(typed({ id: 'flour' }, flour), { ...flour, price: 1.29 }, { price: 0.99 });
    expect(begunFrom(seen, { ...flour, price: 1.29 })).toEqual({ ...flour, price: 1.29 });
  });
  it('keeps the package she typed a price for, and the other way round', () => {
    const now = change(typed({ id: 'flour' }, flour), flour, { price: 0.99 });
    const theirs: Ingredient = { ...flour, amount: 500, unit: 'g', note: 'Lidl' };
    expect(values(now, theirs)).toMatchObject({ price: 0.99, amount: 1, unit: 'kg', note: 'Lidl' });
    expect(begunFrom(now, theirs)).toEqual({ ...flour, note: 'Lidl' });
    const amount = typeAmount(typed({ id: 'flour' }, flour), flour, 2, true, '2');
    expect(values(amount, { ...flour, price: 1.29 })).toMatchObject({ price: 0.89, amount: 2 });
  });
  it('says so when it is deleted, and starts from that', () => {
    const gone = { ...flour, deletedAt: '2026-12-22T10:00:00Z' };
    expect(begunFrom(change(typed({ id: 'flour' }, flour), flour, { price: 0.99 }), gone)?.deletedAt).toBe(gone.deletedAt);
    expect(begunFrom(typed({ name: 'New' }), undefined)).toBeNull();
  });
  it('was checked today once its price is new', () => {
    const start = typed({ id: 'flour' }, flour);
    expect(values(start, flour).checkedOn).toBe('2026-07-18');
    expect(values(change(start, flour, { note: 'Lidl' }), flour).checkedOn).toBe('2026-07-18');
    expect(values(change(start, flour, { price: 1 }), flour).checkedOn).toBe(TODAY);
  });
  it('has something to lose only when it differs', () => {
    const start = typed({ id: 'flour' }, flour);
    expect(isUnsaved(start, flour)).toBe(false);
    expect(isUnsaved(change(start, flour, { price: 1 }), flour)).toBe(true);
    expect(isUnsaved(change(change(start, flour, { price: 1 }), flour, { price: 0.89 }), flour)).toBe(false);
  });
});

describe('one she turns out to have', () => {
  const adding = (start: FormStart) => typed(start);
  it('gets what she has typed as her changes', () => {
    const now = asChangeOf(adding({ name: 'flour', price: 0.99, amount: 500, unit: 'g', note: 'Lidl' }), flour);
    expect(values(now, flour)).toEqual({ name: 'Flour', price: 0.99, amount: 500, unit: 'g', note: 'Continente', checkedOn: TODAY });
    expect(isUnsaved(now, flour)).toBe(true);
    expect(begunFrom(now, flour)).toEqual(flour);
  });
  it('stays as it is while she has typed nothing but the name', () => {
    const now = asChangeOf(adding({ name: 'flour' }), flour);
    expect(isUnsaved(now, flour)).toBe(false);
    expect(values(now, flour).checkedOn).toBe('2026-07-18');
  });
  it('gets a package from the name only once she has seen it', () => {
    const now = adding({ name: 'flour 500 g', price: 0.99 });
    expect(values(asChangeOf(now, flour), flour)).toMatchObject({ price: 0.99, amount: 1, unit: 'kg' });
    expect(values(asChangeOf(see(now), flour), flour)).toMatchObject({ amount: 500, unit: 'g' });
  });
  it('reads “1.000” by the unit it has', () => {
    const grams = { ...flour, amount: 500, unit: 'g' as const };
    const now = typeAmount(adding({ name: 'flour' }), undefined, 1, true, '1.000');
    expect(values(asChangeOf(now, grams), grams).amount).toBe(1000);
    expect(values(asChangeOf(now, flour), flour).amount).toBe(1);
  });
});
