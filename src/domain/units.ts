import type { Unit } from './types';

type Family = 'weight' | 'volume' | 'count';

const UNITS: Record<Unit, { family: Family; factor: number }> = {
  g: { family: 'weight', factor: 1 },
  kg: { family: 'weight', factor: 1000 },
  ml: { family: 'volume', factor: 1 },
  L: { family: 'volume', factor: 1000 },
  piece: { family: 'count', factor: 1 },
};

export function isUnit(value: unknown): value is Unit {
  return typeof value === 'string' && Object.hasOwn(UNITS, value);
}

/** Weight and volume never convert into each other: that would be guessing with money. */
export function compatible(a: Unit, b: Unit): boolean {
  return UNITS[a].family === UNITS[b].family;
}

/** Amount in grams, millilitres or pieces. */
export function toBase(amount: number, unit: Unit): number {
  return amount * UNITS[unit].factor;
}
