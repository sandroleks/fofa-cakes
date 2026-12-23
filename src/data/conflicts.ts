// How changes relate: what a newer one contains, and what becomes of one when
// another device changed the same. Nothing here knows about storage or sending.
import type { Cake, ShownCake } from '../domain/types';
import { madeFrom, onVersion } from '../domain/versions';
import { clashing, hersOf, isFields, putOn, type CakeChange, type Fields, type MenuFields } from './fields';
import { rowOf, type Change } from './layers';
import type { Entry } from './outbox';
import { isRow, onTheirs, type Row } from './rows';

/**
 * The earlier changes that a change contains, so that they need no message or draft
 * any more. Two cake changes can stand side by side, made from the same old copy: a
 * newer one contains an older one only when it was made from it. A change of a few fields
 * made on top of a recipe edit does not contain that edit, only what it `replaces`.
 */
export function contained(change: Change): string[] {
  if (change.type !== 'cake') return [];
  return [isFields(change) ? undefined : change.cake.after, change.replaces].filter((id) => id !== undefined);
}

/**
 * `change` contains `older`, and speaks for it from now on. A recipe made on top of a price
 * doesn't: it may yet go on another cake, without that price. See `clearOlder` in saver.ts.
 */
export const speaksFor = (change: Change, older: Entry): boolean => contained(change).includes(older.id)
  && (!isFields(older.change) || (change as CakeChange).replaces === older.id);

/**
 * Whether a failed change no longer matters once `newer` has an outcome. For an
 * ingredient or her usual costs that depends on what it changed: see `unanswered`.
 */
export function supersedes(newer: Entry, older: Entry): boolean {
  if (!older.failed || rowOf(newer.change) !== rowOf(older.change)) return false;
  if (newer.change.type === 'cake') return speaksFor(newer.change, older);
  if (older.change.type === 'cake' || older.order >= newer.order) return false;
  // Bringing it back says nothing about a value that she had changed.
  if (newer.change.type === 'restore') return older.change.type === 'remove' || older.change.type === 'restore';
  return !(isRow(newer.change) && isRow(older.change));
}

/** Another device changed the same, or deleted the cake. Both cakes go to `keepMine`; `mine` to `giveUp`. */
export interface Question {
  id: string;
  /** The other device's cake with what she changed. */
  mine: ShownCake;
  theirs: Cake | null;
  /** She deleted the cake herself. */
  byHer?: true;
  /**
   * What both changed, with her values. When the cake was deleted, all she has changed: there is
   * only one question about it, and that is one about the price when the price is among them.
   */
  fields: Fields;
}
export type PriceQuestion = Question;
export interface MenuQuestion extends Question {
  fields: MenuFields;
}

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
  if (!isFields(change)) return undefined;
  return clashing(change, theirs as Cake).length === 0 ? putOn(theirs as Cake, change) : undefined;
}

/** Undefined for everything that isn't about a few fields that both changed. */
export function questionOf({ id, change, failed }: Entry): Question | undefined {
  if (!isFields(change) || failed?.kind !== 'changed-elsewhere') return undefined;
  const theirs = failed.theirs as Cake | null;
  const fields = hersOf(change);
  return { id, mine: madeFrom(onVersion(theirs ?? change.cake, fields), id), theirs, fields, ...(failed.byHer && { byHer: true }) };
}
