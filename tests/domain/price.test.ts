import { describe, expect, it } from 'vitest';
import { eur, parseNumber, parsePrice, priceText } from '../../src/domain/format';
import { canBePrice, isLoss, keptPercent, keptShare, roundPrice, samePrice, shownKeep } from '../../src/domain/price';

describe('what she keeps, as shown', () => {
  it('is the shown price minus the shown cost', () => {
    // 64,89 − 40,55 = 24,34, although the exact difference shows as 24,33.
    expect(eur(64.8864 - 40.554)).toMatch(/^24,33/);
    expect(shownKeep(64.8864, 40.554)).toBe(24.34);
    expect(shownKeep(30, 40.554)).toBe(-10.55);
  });
  it('adds up for every price and cost', () => {
    const cents = (value: number) => Math.round(Number(priceText(value).replace(',', '.')) * 100);
    for (let i = 0; i < 2000; i += 1) {
      const price = i * 0.0973 + 0.005;
      const cost = i * 0.0611 + 1.005;
      expect(cents(shownKeep(price, cost))).toBe(cents(price) - cents(cost));
    }
  });
  it('is a loss only when a cent or more is missing', () => {
    expect(isLoss(shownKeep(40.551, 40.554))).toBe(false);
    expect(isLoss(shownKeep(40.55, 40.554))).toBe(false);
    expect(isLoss(shownKeep(40.54, 40.554))).toBe(true);
  });
  it('is never all of the price while there are costs', () => {
    expect(keptPercent(65, 40.554)).toBe(38);
    expect(keptPercent(1000, 1)).toBe(99);
    expect(keptPercent(30, 0)).toBe(100);
    expect(keptPercent(30, 0.004)).toBe(100);
    expect(keptPercent(30, 40)).toBe(0);
  });
  it('is a share of the price between nothing and all of it', () => {
    expect(keptShare(80, 40)).toBe(0.5);
    expect(keptShare(65, 40.554)).toBeCloseTo(24.45 / 65);
    expect(keptShare(30, 40)).toBe(0);
    expect(keptShare(0, 0)).toBe(0);
    expect(keptShare(30, 0)).toBe(1);
  });
});

describe('roundPrice', () => {
  it('goes up to the next whole euro', () => {
    expect(roundPrice(64.8864)).toBe(65);
    expect(roundPrice(64.01)).toBe(65);
  });
  it('offers nothing for a price that already shows as whole euros', () => {
    expect(roundPrice(65)).toBeNull();
    expect(roundPrice(64.999)).toBeNull();
    expect(roundPrice(65.0000001)).toBeNull();
    expect(roundPrice(65.004)).toBeNull();
  });
  it('rounds the way the display does, also at half a cent', () => {
    for (const price of [1.005, 8.345, 64.995, 1.115, 10.235, 65.005]) {
      const shown = Number(priceText(price).replace(',', '.'));
      expect(roundPrice(price)).toBe(Number.isInteger(shown) ? null : Math.ceil(shown));
    }
  });
});

describe('parsePrice', () => {
  it('reads what she can type', () => {
    expect(parsePrice('65')).toBe(65);
    expect(parsePrice(' 64,5 ')).toBe(64.5);
    expect(parsePrice('64.5')).toBe(64.5);
    expect(parsePrice('64.50')).toBe(64.5);
  });
  it('takes a dot before exactly three digits as a thousands separator', () => {
    expect(parsePrice('1.200')).toBe(1200);
    expect(parsePrice('1.234,50')).toBe(1234.5);
    expect(parsePrice('12.345.678')).toBe(12_345_678);
    expect(parsePrice('1 234,50')).toBe(1234.5);
    // Nobody writes a thousands separator after a zero.
    expect(parsePrice('0.500')).toBe(0.5);
  });
  it('takes the € she may type with it', () => {
    for (const text of ['65 €', '65€', '€65', '€ 65,00', '65\u00a0€']) expect(parsePrice(text)).toBe(65);
    expect(parsePrice('1.234,50 €')).toBe(1234.5);
    expect(parsePrice('€')).toBeNull();
    expect(parsePrice('6€5')).toBeNull();
  });
  it('reads back what it writes', () => {
    for (const price of [65, 1234.5, 12_345, 1_234_567.89]) expect(parsePrice(priceText(price))).toBe(price);
  });
  it('refuses the rest', () => {
    for (const text of ['', 'abc', '6x', '1.23.456', '1,234.50']) expect(parsePrice(text)).toBeNull();
  });
  it('leaves recipe amounts alone', () => expect(parseNumber('1.250')).toBe(1.25));
});

it('only a cent or more can be a price', () => {
  expect([0, 0.001, -5].map(canBePrice)).toEqual([false, false, false]);
  expect([0.01, 65].map(canBePrice)).toEqual([true, true]);
});

it('compares prices as they are shown', () => {
  expect(samePrice(64.8864, 64.89)).toBe(true);
  expect(samePrice(64.88, 64.89)).toBe(false);
});

it('groups thousands as amounts elsewhere do', () => {
  for (const price of [1234.5, 12_345, 1_234_567.89]) expect(`${priceText(price)}\u00a0€`).toBe(eur(price));
});

it('writes a price with its cents', () => {
  expect([65, 64.9, 64.8864, 1234.5].map(priceText)).toEqual(['65,00', '64,90', '64,89', '1234,50']);
});
