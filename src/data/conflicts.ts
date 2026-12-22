// How changes relate: what a newer one contains, and what becomes of a price when
// another device changed the same cake. Nothing here knows about storage or sending.
import type { Cake, Ingredient, Settings, ShownCake } from '../domain/types';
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

/** An ingredient or her usual costs: what she sees and changes in one form, field by field. */
type Row = Ingredient | Settings;
export type RowChange = Extract<Change, { type: 'ingredient' | 'settings' }>;
export const isRow = (change: Change): change is RowChange => change.type === 'ingredient' || change.type === 'settings';

const valueOf = (change: RowChange): Row => (change.type === 'ingredient' ? change.item : change.settings);
const withValue = (change: RowChange, value: Row): RowChange =>
  (change.type === 'ingredient' ? { ...change, item: value as Ingredient } : { ...change, settings: value as Settings });

/**
 * What she can change, and what of it belongs together. A price says nothing without
 * its package: hers on theirs would make every cake wrong.
 */
type Part = readonly string[];
const PARTS: Record<RowChange['type'], readonly Part[]> = {
  ingredient: [['name'], ['note'], ['price', 'amount', 'unit']],
  settings: [['hourlyRate'], ['box'], ['energy'], ['delivery'], ['markup'], ['menuTitle']],
};

const field = (row: Row, key: string) => {
  const value = (row as unknown as Record<string, unknown>)[key];
  return typeof value === 'string' ? value.trim() : value;
};
const same = (a: Row, b: Row, part: Part) => part.every((key) => field(a, key) === field(b, key));
const differing = (parts: readonly Part[], a: Row, b: Row) => parts.filter((part) => !same(a, b, part));
/** `to`, with these parts of `of`. */
const withParts = <T extends Row>(to: T, of: Row, parts: readonly Part[]): T =>
  ({ ...to, ...Object.fromEntries(parts.flat().map((key) => [key, (of as unknown as Record<string, unknown>)[key]])) });

/** Everything she can edit is equal, and both are deleted or neither. Null is "not there". */
export function sameIngredient(a: Ingredient | null, b: Ingredient | null): boolean {
  if (!a || !b) return a === b;
  return differing(PARTS.ingredient, a, b).length === 0 && a.checkedOn === b.checkedOn
    && (a.deletedAt === null) === (b.deletedAt === null);
}
export const sameSettings = (a: Settings | null, b: Settings | null): boolean =>
  (!a || !b ? a === b : differing(PARTS.settings, a, b).length === 0);

/** Nothing of it is left to write. */
export const isStored = (change: RowChange, stored: Row): boolean => (change.type === 'ingredient'
  ? sameIngredient(stored as Ingredient, change.item) : sameSettings(stored as Settings, change.settings));

/**
 * What she changed, on top of what the other device has. `clash`: both changed the
 * same part, or it was deleted there, so she has to choose.
 */
export function onTheirs(change: RowChange, theirs: Row): { change: RowChange; clash: boolean } {
  const [value, from] = [valueOf(change), change.from!];
  const hers = differing(PARTS[change.type], value, from);
  const clash = hers.some((part) => !same(theirs, from, part) && !same(theirs, value, part));
  const merged = withParts(theirs, value, hers);
  if (change.type === 'settings') return { change: withValue(change, merged), clash };
  const [item, start, other] = [value, from, theirs] as Ingredient[] as [Ingredient, Ingredient, Ingredient];
  // The day of the check goes with the price, and is never a question.
  const { checkedOn } = item.checkedOn === start.checkedOn ? other : item;
  return {
    change: withValue(change, { ...merged as Ingredient, checkedOn, deletedAt: null }),
    clash: clash || (other.deletedAt !== null && start.deletedAt === null),
  };
}

/**
 * A change that clashes, in two: `asked` is what both changed, and `rest` what only she
 * did. The rest needn't wait for her answer. Null when there is none. When it was deleted
 * there, she is asked about everything.
 */
export function split(change: RowChange, theirs: Row): { asked: RowChange; rest: RowChange | null } {
  const [value, from] = [valueOf(change), change.from!];
  const all = onTheirs(change, theirs).change;
  const deleted = change.type === 'ingredient' && (theirs as Ingredient).deletedAt !== null && (from as Ingredient).deletedAt === null;
  const hers = differing(PARTS[change.type], value, theirs).filter((part) => !same(value, from, part));
  const alone = deleted ? [] : hers.filter((part) => same(theirs, from, part));
  if (alone.length === 0) return { asked: all, rest: null };
  return {
    asked: withValue(all, withParts(valueOf(all), theirs, alone)),
    rest: { ...withValue(all, withParts(theirs, value, alone)), from: theirs, touched: valuesOf(value, alone), news: alone.map(nameOf) } as RowChange,
  };
}

const nameOf = (part: Part) => part.join();
const valuesOf = (row: Row, parts: readonly Part[]): Record<string, unknown> =>
  Object.fromEntries(parts.map((part) => [nameOf(part), JSON.stringify(part.map((key) => field(row, key)))]));

/** All parts, by name. */
export const partsIn = (change: RowChange, row: Row = valueOf(change)): Record<string, unknown> => valuesOf(row, PARTS[change.type]);

/** What she changed herself and is still in it, by part, with her values. */
export function hersIn(change: RowChange): Record<string, unknown> {
  const all = valuesOf(valueOf(change), PARTS[change.type]);
  return Object.fromEntries(Object.entries(change.touched ?? {}).filter(([part, value]) => all[part] === value));
}

/**
 * Only what she changed, on top of what she sees now, whatever form it comes from: the
 * rest of an old form must not undo what she has changed since. Where the other device
 * has changed the same part, the change keeps the value she started from, so that she is
 * asked. `isHers`: what she sees there is her own. `isNew`: it is neither stored, as far as
 * this phone knows, nor on its way.
 */
export function onView(
  change: RowChange, now: Row, isHers: (part: string, value: unknown) => boolean, isNew: (part: string, value: unknown) => boolean,
): RowChange {
  const [value, from] = [valueOf(change), change.from!];
  const touched = differing(PARTS[change.type], value, from);
  const seen = valuesOf(now, PARTS[change.type]);
  const values = valuesOf(value, touched);
  const asks = touched.filter((part) => !same(now, from, part) && !same(now, value, part)
    && !isHers(nameOf(part), seen[nameOf(part)]));
  const start = withParts(now, from, asks);
  const wasThere = change.type === 'ingredient' && (from as Ingredient).deletedAt === null;
  return {
    ...onTheirs(change, now).change, from: wasThere ? { ...start as Ingredient, deletedAt: null } : start,
    touched: values, news: Object.entries(values).filter(([part, mine]) => isNew(part, mine)).map(([part]) => part),
  } as RowChange;
}

/**
 * `to` was made on top of `of`, in these parts. It takes over where that one started, so
 * that it speaks for both.
 */
function takeStart(to: RowChange, of: RowChange, parts: readonly Part[]): RowChange {
  if (!to.from || !of.from) return { ...to, from: of.from } as RowChange;
  const from = of.from;
  // Where it goes back to that start, she has taken the older one back. But not when
  // something else was stored by then: that she wants to change, and may have to be asked.
  const over = parts.filter((part) => !(same(valueOf(to), from, part) && isNews(to, part)));
  return {
    ...to, from: withParts(to.from as Row, from, over),
    ...(to.compares && { touched: { ...valuesOf(valueOf(to), over), ...to.touched } }),
  } as RowChange;
}
const isNews = (change: RowChange, part: Part) => change.news?.includes(nameOf(part)) ?? false;

/** A newer change in the place of an unsent one. */
export function inPlaceOf(older: RowChange, newer: RowChange): RowChange {
  const change = takeStart(newer, older, older.from ? differing(PARTS[older.type], valueOf(older), older.from) : []);
  if (!older.compares && !newer.compares) return change;
  const news = [...(older.news ?? []).filter((part) => !(part in (newer.touched ?? {}))), ...(newer.news ?? [])];
  return { ...change, compares: true, touched: { ...older.touched, ...newer.touched }, news };
}

/** The parts of a failed change that she would lose. */
function atStake(change: RowChange, failed: Entry['failed']): readonly Part[] {
  // `onTheirs` has put only hers on theirs.
  const theirs = change.compares && failed?.kind === 'changed-elsewhere' ? failed.theirs as Row | null : null;
  const other = theirs ?? change.from;
  return other ? differing(PARTS[change.type], valueOf(change), other) : PARTS[change.type];
}

/** The next change to the row was made on top of one that has failed. */
export function startOver(next: Change, { change, failed }: Entry): Change {
  if (!('from' in next) || !('from' in change)) return next;
  if (!isRow(change) || !change.from || !next.from) return { ...next, from: change.from } as Change;
  // Only for the parts it has from that one. The rest is as she saw it, perhaps from the
  // other device, or in the first moment after a start, before the older one was there.
  const from = next.from as Row;
  const built = atStake(change, failed).filter((part) => same(from, valueOf(change), part));
  return isRow(next) ? takeStart(next, change, built) : { ...next, from: withParts(from, change.from, built) } as Change;
}

/**
 * A failed change without the parts that `next` puts back to where she started: she has
 * taken them back, so there is nothing to ask. Null when nothing is left.
 */
export function withoutTakenBack({ change, failed }: Entry, next: Change): Change | null {
  if (!isRow(change) || !isRow(next) || !change.from) return change;
  const { from } = change;
  const open = atStake(change, failed);
  // It must have been made on this one, or it only never knew of it.
  const back = open.filter((part) => same(valueOf(next), from, part) && next.from && same(next.from, valueOf(change), part)
    && !isNews(next, part));
  if (back.length === 0) return change;
  if (back.length === open.length) return null;
  const stored = failed?.kind === 'changed-elsewhere' ? failed.theirs as Row | null : null;
  return withValue(change, withParts(valueOf(change), stored ?? from, back));
}

/**
 * What is left of the question about a failed change, once a newer change to the same
 * row has an outcome. She has answered it only for what she has changed since. Null
 * when nothing is left.
 */
export function unanswered({ change, failed }: Entry, newer: Change): Change | null {
  if (!isRow(change) || !isRow(newer) || !newer.from) return null;
  const open = atStake(change, failed);
  const since = newer.touched ? Object.keys(newer.touched) : differing(PARTS[newer.type], valueOf(newer), newer.from).map(nameOf);
  const left = open.filter((part) => !since.includes(nameOf(part)));
  if (left.length === 0) return null;
  if (left.length === open.length) return change;
  const stored = failed?.kind === 'changed-elsewhere' ? failed.theirs as Row | null : change.from;
  return withValue(change, withParts(valueOf(change), stored ?? valueOf(change), open.filter((part) => !left.includes(part))));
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
