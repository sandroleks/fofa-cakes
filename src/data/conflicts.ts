// How changes relate: what a newer one contains, and what becomes of a price when
// another device changed the same cake. Nothing here knows about storage or sending.
import type { Cake, ShownCake } from '../domain/types';
import { rowOf, type Change } from './layers';
import type { Entry } from './outbox';
import { isRow, onTheirs, type Row } from './rows';

export type CakeChange = Extract<Change, { type: 'cake' }>;

/** Only her price; the rest of the cake is as she saw it, and not what she asked for. */
export const isPrice = (change: Change): change is CakeChange =>
  change.type === 'cake' && change.wasPrice !== undefined;

/**
 * The earlier changes that a change contains, so that they need no message or draft
 * any more. Two cake changes can stand side by side, made from the same old copy: a
 * newer one contains an older one only when it was made from it. A price made on top
 * of a recipe edit does not contain that edit, only the price it `replaces`.
 */
export function contained(change: Change): string[] {
  if (change.type !== 'cake') return [];
  return [change.wasPrice === undefined ? change.cake.after : undefined, change.replaces].filter((id) => id !== undefined);
}

/**
 * Whether a failed change no longer matters once `newer` has an outcome. For an
 * ingredient or her usual costs that depends on what it changed: see `unanswered`.
 */
export function supersedes(newer: Entry, older: Entry): boolean {
  if (!older.failed || rowOf(newer.change) !== rowOf(older.change)) return false;
  if (newer.change.type === 'cake') return contained(newer.change).includes(older.id);
  if (older.change.type === 'cake' || older.order >= newer.order) return false;
  // Bringing it back says nothing about a value that she had changed.
  if (newer.change.type === 'restore') return older.change.type === 'remove' || older.change.type === 'restore';
  return !(isRow(newer.change) && isRow(older.change));
}

/** Another device changed the price too, or deleted the cake. Both go to `keepMine`; `mine` to `giveUp`. */
export interface PriceQuestion {
  id: string;
  /** The other device's cake with her price. */
  mine: ShownCake;
  theirs: Cake | null;
}

/** Her price on the other device's cake. */
export const putOn = (theirs: Cake, change: CakeChange): CakeChange =>
  ({ ...change, cake: { ...theirs, myPrice: change.cake.myPrice }, merged: true });

/**
 * The change on what the other device has, when there is nothing to ask: they changed
 * something else, or to the same value. Undefined when she has to choose.
 */
export function rebased(change: Change, theirs: unknown): Change | undefined {
  if (theirs === null) return undefined;
  if (isRow(change) && change.compares && change.from) {
    const { change: merged, clash } = onTheirs(change, theirs as Row);
    return clash ? undefined : { ...merged, from: theirs } as Change;
  }
  if (!isPrice(change)) return undefined;
  const cake = theirs as Cake;
  return cake.myPrice === change.wasPrice || cake.myPrice === change.cake.myPrice ? putOn(cake, change) : undefined;
}

/** Undefined for everything that isn't about a price that both changed. */
export function questionOf({ id, change, failed }: Entry): PriceQuestion | undefined {
  if (!isPrice(change) || failed?.kind !== 'changed-elsewhere') return undefined;
  const theirs = failed.theirs as Cake | null;
  return { id, mine: { ...(theirs ?? change.cake), myPrice: change.cake.myPrice, after: id }, theirs };
}
