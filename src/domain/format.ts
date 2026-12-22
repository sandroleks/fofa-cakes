import { unitCost } from './cost';
import type { Ingredient, Unit } from './types';

const euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const cents = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const decimals = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 3, useGrouping: false });

/** 12.5 -> "12,50 €" */
export function eur(value: number): string {
  return euros.format(value);
}

/** A cost of a fraction of a cent is not nothing: "less than 0,01 €". */
export function smallEur(value: number): string {
  return value > 0 && eur(value) === eur(0) ? `less than ${eur(0.01)}` : eur(value);
}

/** 65 -> "65,00", and thousands as in `eur`. For a price field, where the € stands beside it. */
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

/**
 * Like parseNumber, for prices only: a dot before exactly three digits separates
 * thousands, so "1.200" is 1200 and "1.234,50" is 1234,5. In a recipe "1.250" kg
 * must stay one and a quarter: for amounts there is parseAmount. She may type the € too.
 */
export function parsePrice(text: string): number | null {
  return parseNumber(withoutThousands(text.replace(/\s/g, '').replace(/^€|€$/, '')));
}

/**
 * An amount in `unit`, in a recipe or on a package. With g and ml a dot before exactly three
 * digits separates thousands, as in a price: nobody weighs 1,2 g of flour. "1.250" kg stays
 * one and a quarter.
 */
export function parseAmount(text: string, unit: Unit): number | null {
  const plain = text.replace(/\s/g, '');
  return parseNumber(unit === 'g' || unit === 'ml' ? withoutThousands(plain) : plain);
}

function withoutThousands(text: string): string {
  return /^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(text) ? text.replaceAll('.', '') : text;
}
