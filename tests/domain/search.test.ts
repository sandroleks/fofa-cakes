import { describe, expect, it } from 'vitest';
import { amountText, inputText, parseNumber, unitPriceText } from '../../src/domain/format';
import { canAddToPantry, searchByName } from '../../src/domain/search';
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
  it('finds everything for an empty query', () => expect(searchByName(pantry, ' ')).toHaveLength(5));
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
