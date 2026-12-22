import { parseNumber } from './format';

const cents = (price: number) => Math.round(price * 100);

/** Equal once shown: 64,8864 and 64,89 are both "64,89 €". */
export function samePrice(a: number, b: number): boolean {
  return cents(a) === cents(b);
}

export function isLoss(keep: number): boolean {
  return cents(keep) < 0;
}

/** The next whole euro. Null when the price already shows as whole euros. */
export function roundPrice(price: number): number | null {
  const shown = cents(price);
  return shown % 100 === 0 ? null : Math.ceil(shown / 100);
}

/** What she typed as her price: `price: null` means the suggested one. Null when it can't be a price. */
export function readPrice(text: string): { price: number | null } | null {
  if (text.trim() === '') return { price: null };
  const price = parseNumber(text);
  return price !== null && cents(price) > 0 ? { price } : null;
}
