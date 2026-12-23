// Which of the drafts on this phone hold something she would lose. Only rules.
import { isUnsaved, type Draft } from '../../data/drafts';
import { sameCake, sameRecipe } from '../../domain/recipe';
import type { Cake, Settings, ShownCake } from '../../domain/types';
import { madeFrom, recipeOn } from '../../domain/versions';

/**
 * The drafts that hold something she would lose, each version once. A save that failed leaves the
 * same version twice: here, and where the saver keeps it. `cake` is then the saver's, whose mark
 * lets the next save clear both. `base` is the editor's.
 */
export function unfinishedOnly(drafts: readonly Draft[], cakes: readonly Cake[], settings: Settings): Draft[] {
  const open = drafts.filter(({ cake, source }) => {
    // The cake page keeps a price that waits for the connection there: that is finished.
    if (source === 'price') return false;
    return isUnsaved(cake, cakes, settings);
  });
  return open.flatMap((draft, index) => {
    const same = twins(draft, open);
    if (same[0] !== draft && open.indexOf(same[0]!) < index) return [];
    const own = same.find(({ source }) => source === 'edit');
    const failed = same.find(({ source }) => source !== 'edit');
    return own && failed ? [{ ...own, cake: failed.cake }] : [draft];
  });
}

/** The drafts that hold just the same version of the same cake. A draft is always one of its own. */
export const twins = (draft: Draft, drafts: readonly Draft[]): Draft[] =>
  drafts.filter((other) => other === draft
    || (other.source !== 'price' && other.cake.id === draft.cake.id && sameCake(other.cake, draft.cake)));

/** The drafts that go with a cake she deleted `at` that time. What she has typed since stays. */
export const goneWith = (drafts: readonly Draft[], at: string): Draft[] => drafts.filter(({ changedAt }) => changedAt <= at);

/** Which of those come back with Undo: not where she has begun a newer one since. `now`: the drafts on the phone. */
export const comeBack = (gone: readonly Draft[], now: readonly Draft[]): Draft[] =>
  gone.filter(({ cake, source }) => !now.some((other) => other.source === source && other.cake.id === cake.id));

/**
 * Undo has brought a cake back. Deleting and restoring gave it a new version, so her drafts of
 * `deleted`, the cake as she saw it then, go on from that one: saving them would otherwise ask her
 * about a change that nobody made. But only when it is still that cake. If another device had
 * changed it, they stay what they were made from, and saving one asks her. Returns those that
 * change. `now`: the drafts on the phone.
 */
export function draftsBack(gone: readonly Draft[], now: readonly Draft[], deleted: ShownCake, restored: Cake): Draft[] {
  if (!sameCake(restored, deleted)) return [];
  return gone.flatMap((draft) => {
    const { cake, base, source } = draft;
    const untouched = now.some((other) => other.source === source && sameCake(other.cake, cake));
    if (!untouched || cake.version !== deleted.version || (base && !sameRecipe(base, deleted))) return [];
    return [{ ...draft, cake: madeFrom(recipeOn(cake, restored), cake.after), ...(base && { base: restored }) }];
  });
}
