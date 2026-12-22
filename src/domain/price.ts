// Prices as she sees them. Everything here compares and subtracts what is shown,
// in whole cents, so that the numbers on a screen always add up. What is stored
// and calculated (cost.ts) is never rounded.

/** Rounds exactly as `eur` and `priceText` do, also at half a cent. */
const shown = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
const cents = (value: number) => Math.round(Number(shown.format(value)) * 100);

/**
 * What she keeps, for every place that shows it: the shown price minus the shown
 * cost, so 64,89 − 40,55 is 24,34. Less than 0 is a loss.
 */
export function shownKeep(price: number, cost: number): number {
  return (cents(price) - cents(cost)) / 100;
}

export function isLoss(keep: number): boolean {
  return cents(keep) < 0;
}

/** The part of the price she keeps, from 0 to 1. For the ring and the bar. */
export function keptShare(price: number, cost: number): number {
  if (cents(price) <= 0) return 0;
  return Math.min(1, Math.max(0, shownKeep(price, cost) / (cents(price) / 100)));
}

/** The same in per cent, for the ring. Never 100 while there are costs. */
export function keptPercent(price: number, cost: number): number {
  return Math.min(Math.round(keptShare(price, cost) * 100), cents(cost) > 0 ? 99 : 100);
}

/** Equal once shown: 64,8864 and 64,89 are both "64,89 €". */
export function samePrice(a: number, b: number): boolean {
  return cents(a) === cents(b);
}

/** The next whole euro. Null when the price already shows as whole euros. */
export function roundPrice(price: number): number | null {
  const value = cents(price);
  return value % 100 === 0 ? null : Math.ceil(value / 100);
}

/** Zero, less, and what shows as zero are not prices. */
export function canBePrice(price: number): boolean {
  return cents(price) > 0;
}
