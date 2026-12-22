// How changes relate: what a newer one contains, and what becomes of a price when
// another device changed the same cake. Nothing here knows about storage or sending.
import type { Cake, Ingredient, ShownCake } from '../domain/types';
import { rowOf, type Change } from './layers';
import type { Entry } from './outbox';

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
 * Whether a failed change no longer matters once `newer` has an outcome. For anything
 * but a cake the whole row is replaced each time, so the newest one is what she wants.
 */
export function supersedes(newer: Entry, older: Entry): boolean {
  if (!older.failed || rowOf(newer.change) !== rowOf(older.change)) return false;
  if (newer.change.type === 'cake') return contained(newer.change).includes(older.id);
  return older.change.type !== 'cake' && older.order < newer.order;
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

/** Everything she can edit is equal, and both are deleted or neither. Null is "not there". */
export function sameIngredient(a: Ingredient | null, b: Ingredient | null): boolean {
  if (!a || !b) return a === b;
  return a.name.trim() === b.name.trim() && sameCost(a, b) && a.note.trim() === b.note.trim() && a.checkedOn === b.checkedOn
    && (a.deletedAt === null) === (b.deletedAt === null);
}

/** A price says nothing without its package. */
const sameCost = (a: Ingredient, b: Ingredient) => a.price === b.price && a.amount === b.amount && a.unit === b.unit;

/**
 * What she changed of an ingredient, on top of what the other device has. `clash`: both
 * changed the same thing, or it was deleted there, so she has to choose. A price and a
 * package count as the same thing: hers on theirs would make every cake wrong.
 */
export function onIngredient(item: Ingredient, from: Ingredient, theirs: Ingredient): { item: Ingredient; clash: boolean } {
  let clash = theirs.deletedAt !== null && from.deletedAt === null;
  /** Whether hers goes in. */
  const hers = (same: (a: Ingredient, b: Ingredient) => boolean) => {
    if (same(item, from)) return false;
    if (!same(theirs, from) && !same(theirs, item)) clash = true;
    return true;
  };
  const merged = { ...theirs, deletedAt: null };
  if (hers((a, b) => a.name.trim() === b.name.trim())) merged.name = item.name;
  if (hers((a, b) => a.note.trim() === b.note.trim())) merged.note = item.note;
  if (hers(sameCost)) Object.assign(merged, { price: item.price, amount: item.amount, unit: item.unit });
  // The day of the check goes with the price, and is never a question.
  if (item.checkedOn !== from.checkedOn) merged.checkedOn = item.checkedOn;
  return { item: merged, clash };
}

/**
 * The change on what the other device has, when there is nothing to ask: they changed
 * something else, or to the same value. Undefined when she has to choose.
 */
export function rebased(change: Change, theirs: unknown): Change | undefined {
  if (theirs === null) return undefined;
  if (change.type === 'ingredient' && change.compares && change.from) {
    const { item, clash } = onIngredient(change.item, change.from, theirs as Ingredient);
    return clash ? undefined : { ...change, item, from: theirs as Ingredient };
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
