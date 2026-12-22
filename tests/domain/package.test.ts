import { describe, expect, it } from 'vitest';
import { packageIn, usualUnit } from '../../src/domain/package';

describe('packageIn', () => {
  it.each([
    ['Flour T55 1 kg', 1, 'kg'],
    ['Unsalted butter 250g', 250, 'g'],
    ['Whipping cream 33% 500 ml', 500, 'ml'],
    ['Leite meio-gordo 1,5L', 1.5, 'L'],
    ['Azeite 0.75 l', 0.75, 'L'],
    ['Óleo 75 cl', 750, 'ml'],
    ['Leite 1 litro', 1, 'L'],
    ['Farinha 1 quilo', 1, 'kg'],
    ['Manteiga 250 gr, sem sal', 250, 'g'],
    ['Açúcar 1.000 g', 1000, 'g'],
    ['Iogurte 4 x 125 g', 500, 'g'],
    ['Iogurte 4x125g', 500, 'g'],
    ['Eggs M · dozen', 12, 'piece'],
    ['Ovos L, meia dúzia', 6, 'piece'],
    ['Ovos 1 dúzia', 12, 'piece'],
    ['12 ovos', 12, 'piece'],
    ['Caixas para bolo 10 un.', 10, 'piece'],
    ['Борошно 2 кг', 2, 'kg'],
    ['Масло 200 г', 200, 'g'],
    ['Молоко 900 мл', 900, 'ml'],
    ['Яйця 10 шт', 10, 'piece'],
    ['Sugar 1 KG', 1, 'kg'],
  ])('finds the package in “%s”', (name, amount, unit) => {
    expect(packageIn(name)).toEqual({ amount, unit });
  });

  it.each([
    'Flour T55', 'Chocolate 70%', 'Flour', '', 'Eggs L', 'Farinha 55', 'Kinder 2 go', 'Sugar 0 kg', '7UP g', 'Type 00 flour',
  ])('finds none in “%s”', (name) => expect(packageIn(name)).toBeNull());
});

describe('usualUnit', () => {
  it('takes a small number for kilos or litres, and a large one for grams or millilitres', () => {
    expect(usualUnit('weight', 1)).toBe('kg');
    expect(usualUnit('weight', 1.5)).toBe('kg');
    expect(usualUnit('weight', 7)).toBe('g');
    expect(usualUnit('weight', 250)).toBe('g');
    expect(usualUnit('volume', 1)).toBe('L');
    expect(usualUnit('volume', 200)).toBe('ml');
  });
  it('counts pieces whatever the number', () => {
    expect(usualUnit('count', 1)).toBe('piece');
    expect(usualUnit('count', 12)).toBe('piece');
  });
  it('starts with the small unit', () => {
    expect(usualUnit('weight', null)).toBe('g');
    expect(usualUnit('volume', null)).toBe('ml');
  });
});
