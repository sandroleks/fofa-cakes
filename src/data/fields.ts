// Changes to a few fields of a cake: her price, or what the menu shows. Only those are hers. The
// rest of the cake is as it is stored, whatever happens to it while the change is on its way.
// Nothing here knows about storage or sending.
import type { Cake, ShownCake } from '../domain/types';
import type { Finished } from './outbox';
import type { Change } from './layers';

/** What is changed outside the recipe. */
export type Fields = Partial<Pick<Cake, 'myPrice' | 'onMenu' | 'weightLabel' | 'description'>>;
export type MenuFields = Omit<Fields, 'myPrice'>;
export type Key = keyof Fields;

export type CakeChange = Extract<Change, { type: 'cake' }>;
/** Only the fields in `was` are hers, and those are the values she started from. */
export type FieldChange = CakeChange & { was: Fields };

export const isFields = (change: Change): change is FieldChange => change.type === 'cake' && change.was !== undefined;
export const isPrice = (change: Change): change is FieldChange => isFields(change) && 'myPrice' in change.was;
export const isMenu = (change: Change): change is FieldChange => isFields(change) && !isPrice(change);

export const keysOf = (fields: Fields) => Object.keys(fields) as Key[];
export const only = (of: Fields, keys: readonly Key[]): Fields => Object.fromEntries(keys.map((key) => [key, of[key]]));
export const sameField = (a: Fields, b: Fields, key: Key) => a[key] === b[key];
/** What she wants. */
export const hersOf = ({ cake, was }: FieldChange): Fields => only(cake, keysOf(was));

/** Hers on the other device's cake. */
export const putOn = (theirs: Cake, change: FieldChange): FieldChange =>
  ({ ...change, cake: { ...theirs, ...hersOf(change) }, merged: true });

/** What both changed, to something else. */
export const clashing = ({ cake, was }: FieldChange, theirs: Fields): Key[] =>
  keysOf(was).filter((key) => !sameField(theirs, was, key) && !sameField(theirs, cake, key));

/** The change without the other fields. Null when nothing is left. */
export function narrowed(change: FieldChange, keep: (key: Key) => boolean): FieldChange | null {
  const keys = keysOf(change.was).filter(keep);
  if (keys.length === 0) return null;
  return keys.length === keysOf(change.was).length ? change : { ...change, was: only(change.was, keys) };
}

/**
 * A change that clashes, in two: what both changed, and what only she did. The rest needn't
 * wait for her answer.
 */
export function splitFields(change: FieldChange, theirs: Cake): { asked: FieldChange; rest: FieldChange | null } {
  const both = clashing(change, theirs);
  const rest = narrowed(change, (key) => !both.includes(key) && !sameField(theirs, change.cake, key));
  return { asked: narrowed(change, (key) => both.includes(key)) ?? change, rest: rest && putOn(theirs, rest) };
}

/**
 * `next` was made on top of `failed`, which never arrived. So it starts where that one did.
 * Null when she has taken it back: then there is nothing to change any more.
 */
export function goOnFrom(next: FieldChange, failed: FieldChange): FieldChange | null {
  const over = keysOf(next.was).filter((key) => key in failed.was && sameField(next.was, failed.cake, key));
  const change = { ...next, was: { ...next.was, ...only(failed.was, over) } };
  return narrowed(change, (key) => !(over.includes(key) && sameField(change.was, change.cake, key)));
}

/** A change of these fields, and the cake as it was right before it. */
interface Step { id: string; before: ShownCake; change: FieldChange }

/**
 * Copies of a cake that were made before she changed some of these fields, such as the one in an
 * open editor. `finished` says which version a change got.
 */
export function createSteps(finished: ReadonlyMap<string, Finished>) {
  const steps = new Map<string, Step[]>();
  const failures = new Map<string, FieldChange[]>();
  /** What tells one state of a cake from another. */
  const stateOf = ({ version, after }: ShownCake) => {
    const got = after === undefined ? undefined : finished.get(after)?.version;
    return got === undefined ? `${version}/${after ?? ''}` : `${got}/`;
  };
  const isAt = (cake: ShownCake, other: ShownCake) => stateOf(cake) === stateOf(other);

  return {
    isAt,
    add(step: Step) {
      const { id } = step.before;
      steps.set(id, [...steps.get(id) ?? [], step]);
    },
    /** It never arrived: nothing goes on from it. */
    failed(id: string, change: FieldChange) {
      const cakeId = change.cake.id;
      steps.set(cakeId, (steps.get(cakeId) ?? []).filter((step) => step.id !== id));
      failures.set(cakeId, [...failures.get(cakeId) ?? [], change]);
    },
    /** What was there before a value of hers that never arrived. */
    startOf(cake: Cake, key: Key): Fields {
      const failed = failures.get(cake.id)?.findLast((change) => key in change.was && sameField(change.cake, cake, key));
      return failed ? failed.was : cake;
    },
    /** The copy with what she has changed since, so that it goes on from there. */
    onNewest(copy: ShownCake): ShownCake {
      // A value that never arrived, such as a text that the database refuses, only came along.
      const sound = (failures.get(copy.id) ?? []).toReversed().reduce((cake, change) => (
        { ...cake, ...only(change.was, keysOf(change.was).filter((key) => sameField(cake, change.cake, key))) }), copy);
      return (steps.get(copy.id) ?? []).reduce((cake, { id, before, change }) => {
        if (!isAt(cake, before)) return cake;
        const keys = keysOf(change.was).filter((key) => sameField(cake, change.was, key));
        return { ...cake, ...only(change.cake, keys), after: id };
      }, sound);
    },
  };
}
