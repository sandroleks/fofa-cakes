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
 * Whether a failed change no longer matters once `newer` has an outcome. For an
 * ingredient that depends on what it changed: see `unanswered`.
 */
export function supersedes(newer: Entry, older: Entry): boolean {
  if (!older.failed || rowOf(newer.change) !== rowOf(older.change)) return false;
  if (newer.change.type === 'cake') return contained(newer.change).includes(older.id);
  if (older.change.type === 'cake' || older.order >= newer.order) return false;
  // Bringing it back says nothing about a value that she had changed.
  if (newer.change.type === 'restore') return older.change.type === 'remove' || older.change.type === 'restore';
  return !(newer.change.type === 'ingredient' && older.change.type === 'ingredient');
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

type IngredientChange = Extract<Change, { type: 'ingredient' }>;

/**
 * What she can change of an ingredient, and what of it belongs together. A price says
 * nothing without its package: hers on theirs would make every cake wrong.
 */
type Part = readonly (keyof Ingredient)[];
const PARTS: readonly Part[] = [['name'], ['note'], ['price', 'amount', 'unit']];

const same = (a: Ingredient, b: Ingredient, part: Part) => part.every((key) => {
  const [x, y] = [a[key], b[key]];
  return typeof x === 'string' && typeof y === 'string' ? x.trim() === y.trim() : x === y;
});
const differing = (a: Ingredient, b: Ingredient) => PARTS.filter((part) => !same(a, b, part));
/** `to`, with these parts of `of`. */
const withParts = (to: Ingredient, of: Ingredient, parts: readonly Part[]): Ingredient =>
  ({ ...to, ...Object.fromEntries(parts.flat().map((key) => [key, of[key]])) });

/** Everything she can edit is equal, and both are deleted or neither. Null is "not there". */
export function sameIngredient(a: Ingredient | null, b: Ingredient | null): boolean {
  if (!a || !b) return a === b;
  return differing(a, b).length === 0 && a.checkedOn === b.checkedOn && (a.deletedAt === null) === (b.deletedAt === null);
}

/**
 * What she changed of an ingredient, on top of what the other device has. `clash`: both
 * changed the same part, or it was deleted there, so she has to choose.
 */
export function onIngredient(item: Ingredient, from: Ingredient, theirs: Ingredient): { item: Ingredient; clash: boolean } {
  const hers = differing(item, from);
  const clash = (theirs.deletedAt !== null && from.deletedAt === null)
    || hers.some((part) => !same(theirs, from, part) && !same(theirs, item, part));
  // The day of the check goes with the price, and is never a question.
  const { checkedOn } = item.checkedOn === from.checkedOn ? theirs : item;
  return { item: { ...withParts(theirs, item, hers), checkedOn, deletedAt: null }, clash };
}

/** The parts of a failed change that she would lose. */
function atStake({ change, failed }: Entry): readonly Part[] {
  const { item, from, compares } = change as IngredientChange;
  // `onIngredient` has put only hers on theirs.
  const theirs = compares && failed?.kind === 'changed-elsewhere' ? failed.theirs as Ingredient | null : null;
  const other = theirs ?? from;
  return other ? differing(item, other) : PARTS;
}

/**
 * The next change to the row was made on top of one that has failed. It takes over where
 * that one started, so that it speaks for both.
 */
export function startOver(next: Change, failed: Entry): Change {
  const { change } = failed;
  if (!('from' in next) || !('from' in change)) return next;
  if (change.type !== 'ingredient' || !change.from || !next.from) return { ...next, from: change.from } as Change;
  // Only for the parts it has from that one. The rest is as she saw it, perhaps from the
  // other device, or in the first moment after a start, before the older one was there.
  const from = next.from as Ingredient;
  const built = atStake(failed).filter((part) => same(from, change.item, part));
  return { ...next, from: withParts(from, change.from, built) } as Change;
}

/**
 * What is left of the question about a failed change, once a newer change to the same
 * ingredient has an outcome. She has answered it only for what she has changed since.
 * Null when nothing is left.
 */
export function unanswered(older: Entry, newer: Change): Change | null {
  const { change, failed } = older;
  if (change.type !== 'ingredient' || newer.type !== 'ingredient' || !newer.from) return null;
  const open = atStake(older);
  const since = differing(newer.item, newer.from);
  const left = open.filter((part) => !since.includes(part));
  if (left.length === 0) return null;
  if (left.length === open.length) return change;
  const stored = failed?.kind === 'changed-elsewhere' ? failed.theirs as Ingredient | null : change.from;
  return { ...change, item: withParts(change.item, stored ?? change.item, open.filter((part) => !left.includes(part))) };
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
