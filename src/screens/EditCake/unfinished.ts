// Which of the drafts on this phone hold something she would lose. Only rules.
import { isUnsaved, type Draft } from '../../data/drafts';
import { sameCake } from '../../domain/recipe';
import type { Cake, Settings } from '../../domain/types';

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
