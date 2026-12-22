import { describe, expect, it } from 'vitest';
import { packageIn, saysHowMuch, usualUnit } from '../../src/domain/package';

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
    ['Farinha tipo 65 1 kg', 1, 'kg'],
    ['Type 00 flour 1 kg', 1, 'kg'],
    ['Claras 500 g', 500, 'g'],
    ['Борошно 2 кг', 2, 'kg'],
    ['Масло 200 г', 200, 'g'],
    ['Молоко 900 мл', 900, 'ml'],
    ['Яйця 10 шт', 10, 'piece'],
    ['Sugar 1 KG', 1, 'kg'],
    ['Caixas para bolo 10 un.', 10, 'piece'],
    ['12 ovos', 12, 'piece'],
    // Fractions
    ['Farinha 1/2 kg', 0.5, 'kg'],
    ['Farinha ½ kg', 0.5, 'kg'],
    ['Farinha 1 1/2 kg', 1.5, 'kg'],
    ['Farinha 1½kg', 1.5, 'kg'],
    ['Farinha meio quilo', 0.5, 'kg'],
    ['Farinha um quilo e meio', 1.5, 'kg'],
    ['Leite 1 litro e meio', 1.5, 'L'],
    // Dozens
    ['Eggs M · dozen', 12, 'piece'],
    ['Ovos L, meia dúzia', 6, 'piece'],
    ['Ovos 1/2 dúzia', 6, 'piece'],
    ['Ovos 1 dúzia', 12, 'piece'],
    ['Ovos dúzia e meia', 18, 'piece'],
    ['Ovos 2 dúzias', 24, 'piece'],
    ['Eggs half a dozen', 6, 'piece'],
    ['Яйця десяток', 10, 'piece'],
    ['Яйця 2 десятки', 20, 'piece'],
    // Several of them, both ways round
    ['Iogurte 4 x 125 g', 500, 'g'],
    ['Iogurte 4x125g', 500, 'g'],
    ['Leite 1L x 6', 6, 'L'],
    ['Leite 1Lx6', 6, 'L'],
    ['Manteiga 250g x 2', 500, 'g'],
    ['Leite 6 un x 1 L', 6, 'L'],
    ['Leite 1 L × 6 un', 6, 'L'],
  ])('finds the package in “%s”', (name, amount, unit) => {
    expect(packageIn(name)).toEqual({ amount, unit });
  });

  it.each([
    'Flour T55', 'Chocolate 70%', 'Flour', '', 'Eggs L', 'Farinha 55', 'Kinder 2 go', 'Sugar 0 kg', '7UP g', 'Type 00 flour',
    // Two sizes, or a number left over: it could mean anything.
    'Queijo creme 2 un 150 g', 'Farinha 1 kg + 250 g', 'Farinha 1 kg (4 x 250 g)', 'Iogurte 4 125 g', 'Leite 1 L 6', 'Pack 6 leite 1 L',
    'Iogurte 125 g c/ 6', 'Leite 6 x 1 L x 2', 'Farinha 0,5-1 kg', 'Fermento 8 oz', 'Ovos M 12', 'Leite x2 1 L', 'Massa X 1 kg',
    // The size of the eggs, not litres.
    'Ovos 12 L',
  ])('reads nothing from “%s”', (name) => expect(packageIn(name)).toBeNull());
});

describe('saysHowMuch', () => {
  it('tells a name with an unclear amount from one without any', () => {
    expect(['Leite 1 L 6', 'Ovos M 12', 'Leite 1 L'].map(saysHowMuch)).toEqual([true, true, true]);
    expect(['Leite', 'Flour T55', 'Chocolate 70%'].map(saysHowMuch)).toEqual([false, false, false]);
  });
});

describe('usualUnit', () => {
  it('knows only what is clear', () => {
    expect([0.5, 1, 1.5].map((amount) => usualUnit('weight', amount))).toEqual(['kg', 'kg', 'kg']);
    expect([30, 250, 1000].map((amount) => usualUnit('weight', amount))).toEqual(['g', 'g', 'g']);
    expect([1.6, 2, 5, 25, 29].map((amount) => usualUnit('weight', amount))).toEqual([null, null, null, null, null]);
    expect([1, 5, 200].map((amount) => usualUnit('volume', amount))).toEqual(['L', null, 'ml']);
    expect(usualUnit('weight', null)).toBeNull();
  });
  it('counts pieces whatever the number', () => {
    expect([null, 1, 12].map((amount) => usualUnit('count', amount))).toEqual(['piece', 'piece', 'piece']);
  });
});
