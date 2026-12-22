// Prices she is still typing, on this phone (see twice.ts for how they are kept).
import { canBePrice } from '../domain/price';
import type { ShownCake } from '../domain/types';
import { isCake, isObject } from './shape';
import { keptTwice, now, type Damaged } from './twice';

export interface Typed {
  /** As it was when she began, so that a change made elsewhere since then is noticed. */
  cake: ShownCake;
  price: number;
  /** Also tells one text from another: no two from this tab are the same. */
  at: string;
}

const place = keptTwice('fofa-typed', 'typed', isTyped, ({ at }) => at);

/**
 * Null when there would be nothing to ask about: an empty field, what can't be a
 * price, and the price the cake has already.
 */
export function typedNow(cake: ShownCake, price: number | null): Typed | null {
  if (price === null || !Number.isFinite(price) || !canBePrice(price) || price === cake.myPrice) return null;
  return { cake, price, at: now() };
}

/** Whether IndexedDB took the last one. Known a moment too late, so it speaks for the next. */
let took = false;

/** False when this phone can't keep it. */
export function keepTyped(accountId: string, typed: Typed): boolean {
  const kept = place.put(accountId, typed.cake.id, typed);
  void kept.later.then((done) => { took = done; });
  return kept.now || took;
}

/** Drops this text, and not a newer one that another tab has put in its place. */
export function dropTyped(accountId: string, { cake, at }: Typed): void {
  void place.drop(accountId, cake.id, at);
}

/** Newest first, and what can't be read any more, by cake. */
export async function readTyped(accountId: string): Promise<{ typed: Typed[]; damaged: Damaged[] }> {
  const { found, damaged } = await place.read(accountId);
  return { typed: found, damaged };
}

export const dropDamaged = place.forget;

/** For signing out. */
export const dropAllTyped = place.clear;

function isTyped(value: unknown): value is Typed {
  return isObject(value) && isCake(value.cake) && typeof value.price === 'number' && typeof value.at === 'string';
}
