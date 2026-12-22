import { describe, expect, it } from 'vitest';
import { priceText } from '../../src/domain/format';
import { isLoss, readPrice, roundPrice, samePrice } from '../../src/domain/price';
import { findIn } from '../../src/domain/search';

describe('roundPrice', () => {
  it('goes up to the next whole euro', () => {
    expect(roundPrice(64.8864)).toBe(65);
    expect(roundPrice(64.01)).toBe(65);
  });
  it('offers nothing for a price that already shows as whole euros', () => {
    expect(roundPrice(65)).toBeNull();
    expect(roundPrice(64.999)).toBeNull();
    expect(roundPrice(65.0000001)).toBeNull();
  });
});

describe('readPrice', () => {
  it('reads what she can type', () => {
    expect(readPrice('65')).toEqual({ price: 65 });
    expect(readPrice(' 64,5 ')).toEqual({ price: 64.5 });
    expect(readPrice('64.5')).toEqual({ price: 64.5 });
  });
  it('takes an empty field as the suggested price', () => expect(readPrice(' ')).toEqual({ price: null }));
  it('refuses zero, less, next to nothing and text', () => {
    for (const text of ['0', '0,001', '-5', 'abc', '6x']) expect(readPrice(text)).toBeNull();
  });
});

it('compares prices as they are shown', () => {
  expect(samePrice(64.8864, 64.89)).toBe(true);
  expect(samePrice(64.88, 64.89)).toBe(false);
});

it('calls it a loss only when a cent or more is missing', () => {
  expect(isLoss(-0.01)).toBe(true);
  expect(isLoss(-0.001)).toBe(false);
  expect(isLoss(0)).toBe(false);
});

it('writes a price with its cents', () => {
  expect([65, 64.9, 64.8864, 1234.5].map(priceText)).toEqual(['65,00', '64,90', '64,89', '1234,50']);
});

describe('findIn', () => {
  const found = (name: string, query: string) => {
    const at = findIn(name, query);
    return at && name.slice(...at);
  };
  it('finds the part that matches, accents or not', () => {
    expect(found('Bolo de limão', 'limao')).toBe('limão');
    expect(found('Bolo de lima\u0303o', 'limao')).toBe('lima\u0303o');
    expect(found('Bolo de limão', 'LI')).toBe('li');
  });
  it('prefers the start of a word', () => expect(findIn('Cornflour or flour', 'flo')).toEqual([13, 16]));
  it('is null without a match or a query', () => {
    expect(findIn('Tiramisu', 'lemon')).toBeNull();
    expect(findIn('Tiramisu', ' ')).toBeNull();
  });
});
