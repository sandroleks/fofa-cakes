// Prices she is still typing. They are safe on this phone with every key, and never
// sent by themselves: "7" may be the beginning of "75". After a restart she is asked.
import { canBePrice } from '../domain/price';
import type { ShownCake } from '../domain/types';
import { isCake, isObject } from './shape';
import { shelf } from './shelf';

export interface Typed {
  /** As it was when she began, so that a change made elsewhere since then is noticed. */
  cake: ShownCake;
  price: number;
  at: string;
}

const typedOn = (accountId: string) => shelf(`fofa-typed/${accountId}/`);

/**
 * Call it with every change of the field. What can't be a price, an empty field and
 * the price the cake has already leave nothing to ask about, so they clear it.
 * False when this phone can't keep it.
 */
export function keepTyped(accountId: string, cake: ShownCake, price: number | null): boolean {
  if (price === null || !Number.isFinite(price) || !canBePrice(price) || price === cake.myPrice) {
    dropTyped(accountId, cake.id);
    return true;
  }
  return typedOn(accountId).put(cake.id, { cake, price, at: new Date().toISOString() } satisfies Typed);
}

export function dropTyped(accountId: string, cakeId: string): void {
  typedOn(accountId).drop(cakeId);
}

/** Newest first. Damaged ones are left out. */
export function typedFor(accountId: string): Typed[] {
  return readTyped(accountId).typed;
}

/** Also says how many can't be read. */
export function readTyped(accountId: string): { typed: Typed[]; damaged: number } {
  const found = typedOn(accountId).all().map(({ value }) => value);
  const typed = found.filter(isTyped).sort((a, b) => b.at.localeCompare(a.at));
  return { typed, damaged: found.length - typed.length };
}

/** For signing out. */
export function dropAllTyped(accountId: string): void {
  typedOn(accountId).clear();
}

function isTyped(value: unknown): value is Typed {
  return isObject(value) && isCake(value.cake) && typeof value.price === 'number' && typeof value.at === 'string';
}
