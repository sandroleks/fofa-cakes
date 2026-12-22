import { unitCost } from './cost';
import type { Ingredient, Unit } from './types';

const euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const cents = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
const decimals = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 3, useGrouping: false });

/** 12.5 -> "12,50 €" */
export function eur(value: number): string {
  return euros.format(value);
}

/** 65 -> "65,00". For a price field, where the € stands beside it. */
export function priceText(value: number): string {
  return cents.format(value);
}

/** 1500 -> "1500", 2.5 -> "2,5". For reading, not for editing. */
export function numberText(value: number): string {
  return decimals.format(value);
}

export function unitText(unit: Unit): string {
  return unit === 'piece' ? 'pc' : unit;
}

/** "600 g", or "No amount" */
export function amountText(amount: number | null, unit: Unit): string {
  return amount === null ? 'No amount' : `${numberText(amount)} ${unitText(unit)}`;
}

/** Per kg, litre or piece: "0,89 €/kg". Null when it can't be worked out. */
export function unitPriceText(item: Pick<Ingredient, 'price' | 'amount' | 'unit'>): string | null {
  const perBase = unitCost(item);
  if (perBase === null) return null;
  if (item.unit === 'piece') return `${eur(perBase)}/pc`;
  return `${eur(perBase * 1000)}/${item.unit === 'g' || item.unit === 'kg' ? 'kg' : 'L'}`;
}

/** For an input field. At most 3 decimals; the exact value stays until she types. */
export function inputText(value: number | null): string {
  return value === null ? '' : numberText(value);
}

/** Accepts "1,5", "1.5" and " 2 ". Null when there is no number. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s/g, '').replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number.parseFloat(text);
  return Number.isFinite(number) ? number : null;
}
