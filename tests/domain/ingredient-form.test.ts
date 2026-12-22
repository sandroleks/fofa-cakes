// The rules of the ingredient form (src/screens/Pantry/rules.ts).
import { describe, expect, it } from 'vitest';
import type { Ingredient } from '../../src/domain/types';
import {
  begin, bothChanged, change, chooseUnit, errorsOf, isOddPrice, isUnsaved, kindOf, typeAmount, valuesOf, withPackage, without, type Typed,
} from '../../src/screens/Pantry/rules';

const TODAY = '2026-12-22';
const flour: Ingredient = {
  id: 'flour', legacyId: null, name: 'Flour', price: 0.89, amount: 1, unit: 'kg', note: 'Continente', checkedOn: '2026-07-18', deletedAt: null,
};
const typed = (start: Partial<Ingredient>, stored?: Ingredient) => begin(start, stored);
const values = (now: Typed, stored?: Ingredient) => valuesOf(now, stored, TODAY);

describe('kindOf', () => {
  it('goes by the drawing', () => {
    expect(['Leite', 'Natas', 'Azeite', 'Ovos', 'Caixa para bolo', 'Farinha'].map(kindOf))
      .toEqual(['volume', 'volume', 'volume', 'count', 'count', 'weight']);
  });
  it('weighs what is a powder', () => {
    expect(['Leite em pó', 'Milk powder', 'Молоко сухе', 'Вершки порошок', 'Dried milk'].map(kindOf))
      .toEqual(['weight', 'weight', 'weight', 'weight', 'weight']);
  });
});

describe('a new ingredient', () => {
  it('takes the package from the name it starts with', () => {
    expect(values(typed({ name: 'farinha 1 kg' }))).toEqual({
      name: 'farinha 1 kg', price: null, amount: 1, unit: 'kg', note: '', checkedOn: TODAY,
    });
  });
  it('has no unit while it isn’t clear, and then asks for one', () => {
    const five = typeAmount(typed({ name: 'Fermento', price: 0.45 }), undefined, 5, true, '5');
    expect(values(five).unit).toBeNull();
    expect(errorsOf(values(five))).toEqual({ unit: 'Choose a unit.' });
    expect(errorsOf(values(chooseUnit(five, undefined, 'g')))).toEqual({});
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
  it('corrects what it filled in, and takes it back when the name is no longer clear', () => {
    const first = typed({ name: 'Leite 1 L' });
    const rename = (name: string) => values(withPackage(change(first, undefined, { name }), undefined));
    expect(rename('Leite 1 L x 6')).toMatchObject({ amount: 6, unit: 'L' });
    expect(rename('Leite 1 L 6')).toMatchObject({ amount: null, unit: null });
    expect(rename('Leite')).toMatchObject({ amount: 1, unit: 'L' });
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
  it('counts pieces too', () => expect(values(dotted({ name: 'Caixas' }))).toMatchObject({ amount: 1000, unit: 'piece' }));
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
  it('has no opinion about pieces, or while something is missing', () => {
    expect(odd(0.01, 1, 'piece')).toBe(false);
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
    expect(bothChanged(now, theirs)).toEqual([]);
  });
  it('knows when both changed the same thing', () => {
    const now = change(typed({ id: 'flour' }, flour), flour, { price: 0.99 });
    const theirs = { ...flour, price: 1.29 };
    expect(bothChanged(now, theirs)).toEqual(['price']);
    expect(bothChanged(now, { ...flour, price: 0.99 })).toEqual([]);
    expect(values(without(now, ['price']), theirs).price).toBe(1.29);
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
