import { describe, expect, it } from 'vitest';
import { amountText, inputText, parseAmount, parseNumber, smallEur, unitPriceText } from '../../src/domain/format';
import { canAddToPantry, findIn, searchByName } from '../../src/domain/search';
import type { Ingredient } from '../../src/domain/types';

const item = (name: string, deletedAt: string | null = null): Ingredient => ({
  id: name, legacyId: null, name, price: 1, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt,
});
const pantry = [item('Rice flour'), item('Flour T55'), item('Açúcar'), item('Cornflour'), item('Butter', '2026-12-01')];

describe('searchByName', () => {
  it('puts the best match first', () => {
    expect(searchByName(pantry, 'flo').map((found) => found.name)).toEqual(['Flour T55', 'Rice flour', 'Cornflour']);
  });
  it('ignores accents and capitals', () => expect(searchByName(pantry, 'ACUC')[0]!.name).toBe('Açúcar'));
  it('looks for each word on its own, in any order', () => {
    const cakes = [item('Chocolate and raspberry'), item('Raspberry tart'), item('Dark chocolate')];
    const names = (query: string) => searchByName(cakes, query).map((found) => found.name);
    expect(names('raspberry choc')).toEqual(['Chocolate and raspberry']);
    expect(names('choc  RASP')).toEqual(['Chocolate and raspberry']);
    expect(names('choc lemon')).toEqual([]);
    expect(names('chocolate')).toEqual(['Chocolate and raspberry', 'Dark chocolate']);
  });
  it('finds everything for an empty query', () => expect(searchByName(pantry, ' ')).toHaveLength(5));
});

describe('findIn', () => {
  const found = (name: string, query: string) => findIn(name, query).map((at) => name.slice(...at));
  it('finds the part that matches, accents or not', () => {
    expect(found('Bolo de limão', 'limao')).toEqual(['limão']);
    expect(found('Bolo de lima\u0303o', 'limao')).toEqual(['lima\u0303o']);
    expect(found('Bolo de limão', 'LI')).toEqual(['li']);
  });
  it('finds each word on its own, in the order of the name', () => {
    expect(found('Chocolate and raspberry', 'raspberry choc')).toEqual(['Choc', 'raspberry']);
  });
  it('joins parts that touch or overlap', () => {
    expect(found('Chocolate', 'choc chocol')).toEqual(['Chocol']);
  });
  it('prefers the start of a word', () => expect(findIn('Cornflour or flour', 'flo')).toEqual([[13, 16]]));
  it('is empty without a match or a query', () => {
    expect(findIn('Tiramisu', 'lemon')).toEqual([]);
    expect(findIn('Tiramisu', ' ')).toEqual([]);
  });
});

describe('canAddToPantry', () => {
  it('offers new names only', () => {
    expect(canAddToPantry(pantry, 'flour')).toBe(true);
    expect(canAddToPantry(pantry, 'açucar')).toBe(false);
    expect(canAddToPantry(pantry, 'butter')).toBe(true); // deleted, so it isn't in the pantry
    expect(canAddToPantry(pantry, '  ')).toBe(false);
  });
});

describe('texts', () => {
  const nbsp = (text: string | null) => text?.replace(/\s/g, ' ');
  it('shows prices per kg, litre or piece', () => {
    expect(nbsp(unitPriceText({ price: 3.19, amount: 300, unit: 'g' }))).toBe('10,63 €/kg');
    expect(nbsp(unitPriceText({ price: 2.19, amount: 500, unit: 'ml' }))).toBe('4,38 €/L');
    expect(nbsp(unitPriceText({ price: 2.39, amount: 12, unit: 'piece' }))).toBe('0,20 €/pc');
    expect(unitPriceText({ price: 2.39, amount: null, unit: 'g' })).toBeNull();
  });
  it('keeps amounts readable', () => {
    expect(amountText(149.38271604938272, 'g')).toBe('149,383 g');
    expect(inputText(149.38271604938272)).toBe('149,383');
    expect(amountText(null, 'g')).toBe('No amount');
  });
  it('refuses numbers too large to store', () => expect(parseNumber('9'.repeat(400))).toBeNull());
});

describe('an amount she types', () => {
  it('reads a dot before three digits as thousands with g and ml, and only there', () => {
    expect((['g', 'ml', 'kg', 'L', 'piece'] as const).map((unit) => parseAmount('1.200', unit))).toEqual([1200, 1200, 1.2, 1.2, 1.2]);
    expect(parseAmount('1.250', 'kg')).toBe(1.25);
    expect(parseAmount('1.200,5', 'g')).toBe(1200.5);
    expect(parseAmount('12.500.000', 'g')).toBe(12_500_000);
  });
  it('reads everything else as any number', () => {
    expect(['20,5', '20.5', '0.500', '1 200', '12.50'].map((text) => parseAmount(text, 'g'))).toEqual([20.5, 20.5, 0.5, 1200, 12.5]);
    expect(['', 'abc', '1,2,3', '1.200.5'].map((text) => parseAmount(text, 'g'))).toEqual([null, null, null, null]);
  });
});

it('a cost too small for a cent says so, and nothing is still nothing', () => {
  expect([0, 0.0022, 0.005, 1.5].map(smallEur)).toEqual(['0,00 €', 'less than 0,01 €', '0,01 €', '1,50 €'].map((text) => text.replace(/ €/, '\u00a0€')));
});

describe('parseAmount', () => {
  it('reads a dot before three digits as thousands in g and ml only', () => {
    expect(parseAmount('1.000', 'g')).toBe(1000);
    expect(parseAmount(' 2.500 ', 'ml')).toBe(2500);
    expect(parseAmount('1.234,5', 'g')).toBe(1234.5);
    expect(parseAmount('1.250', 'kg')).toBe(1.25);
    expect(parseAmount('1.000', 'L')).toBe(1);
  });
  it('is parseNumber otherwise', () => {
    expect(parseAmount('0.250', 'g')).toBe(0.25);
    expect(parseAmount('1,5', 'g')).toBe(1.5);
    expect(parseAmount('12.5', 'g')).toBe(12.5);
    expect(parseAmount('', 'g')).toBeNull();
    expect(parseAmount('some', 'ml')).toBeNull();
  });
});
