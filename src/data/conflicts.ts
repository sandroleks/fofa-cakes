// How changes relate: what a newer one contains, and what becomes of a price when
// another device changed the same cake. Nothing here knows about storage or sending.
import type { Cake, ShownCake } from '../domain/types';
import { rowOf, type Change } from './layers';
import type { Entry } from './outbox';

export type CakeChange = Extract<Change, { type: 'cake' }>;

/**
 * The changes a change was made from. Two cake changes can stand side by side,
 * made from the same old copy, so a newer one says nothing about an older one unless
 * it was made from it: only then does it contain it.
 */
export const madeFrom = (change: Change): string[] =>
  (change.type === 'cake' ? [change.cake.after, change.replaces].filter((id) => id !== undefined) : []);

/**
 * Whether a failed change no longer matters once `newer` has an outcome. For anything
 * but a cake the whole row is replaced each time, so the newest one is what she wants.
 */
export function supersedes(newer: Entry, older: Entry): boolean {
  if (!older.failed || rowOf(newer.change) !== rowOf(older.change)) return false;
  if (newer.change.type === 'cake') return madeFrom(newer.change).includes(older.id);
  return older.change.type !== 'cake' && older.order < newer.order;
}

/** Another device changed the price too, or deleted the cake. Both go to `keepMine`; `mine` to `giveUp`. */
export interface PriceQuestion {
  id: string;
  /** The other device's cake with her price. */
  mine: ShownCake;
  theirs: Cake | null;
}

/**
 * Her price on the other device's cake, when there is nothing to ask: only the rest
 * was changed there, or the price is the same.
 */
export function rebased(change: Change, theirs: unknown): CakeChange | undefined {
  if (change.type !== 'cake' || change.wasPrice === undefined || theirs === null) return undefined;
  const cake = theirs as Cake;
  const { myPrice } = change.cake;
  if (cake.myPrice !== change.wasPrice && cake.myPrice !== myPrice) return undefined;
  return { ...change, cake: { ...cake, myPrice }, merged: true };
}

/** Undefined for everything that isn't about a price that both changed. */
export function questionOf({ id, change, failed }: Entry): PriceQuestion | undefined {
  if (change.type !== 'cake' || change.wasPrice === undefined || failed?.kind !== 'changed-elsewhere') return undefined;
  const theirs = failed.theirs as Cake | null;
  return { id, mine: { ...(theirs ?? change.cake), myPrice: change.cake.myPrice, after: id }, theirs };
}
