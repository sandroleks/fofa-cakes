// Her unfinished recipes on this phone, for the editor and the list of cakes. `src/data/drafts.ts`
// keeps them, safe from the moment she types a letter.
//
// Only she discards a draft. What a save makes pointless is cleared by the saver.
import { useEffect, useMemo, useState } from 'react';
import { allDrafts, dropDraft, isUnsaved, keepDraft, type Draft } from '../../data/drafts';
import { withLimit } from '../../data/limit';
import { useAccount, useWorkspace } from '../../data/store';
import { now } from '../../data/twice';
import { sameCake } from '../../domain/recipe';
import type { Cake, Settings, ShownCake } from '../../domain/types';

const place = ({ cake, source }: Pick<Draft, 'cake' | 'source'>) => `${cake.id}/${source}`;

/** What the phone held at the last look, so that a screen can show it in its first moment. */
let seen: { accountId: string; drafts: readonly Draft[] } | null = null;
const seenFor = (accountId: string) => (seen?.accountId === accountId ? seen.drafts : null);
function noteSeen(accountId: string, put: Draft | null, away: Pick<Draft, 'cake' | 'source'>) {
  const drafts = seenFor(accountId);
  if (!drafts) return;
  const others = drafts.filter((other) => place(other) !== place(away));
  seen = { accountId, drafts: put ? [put, ...others] : others };
}

/** Every draft of hers, newest first. */
export async function readUnfinished(accountId: string): Promise<Draft[]> {
  const drafts = await allDrafts(accountId);
  seen = { accountId, drafts };
  return drafts;
}

/** She gives a version up, before it was opened. */
export async function dropUnfinished(accountId: string, cake: ShownCake, source: string): Promise<void> {
  noteSeen(accountId, null, { cake, source });
  await dropDraft(accountId, cake.id, source);
}

/** For signing out: nothing of hers stays in memory. The store removes what is on the phone. */
export function dropLastLetters(accountId: string): void {
  if (seen?.accountId === accountId) seen = null;
}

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

/**
 * For the list of cakes: which have unsaved changes, and the new ones that were never saved.
 * `ready` is false for a moment at the start: a list that shows then would move under her finger.
 */
export function useUnfinished(): { ready: boolean; has(cakeId: string): boolean; fresh: ShownCake[] } {
  const { account } = useAccount();
  const { cakes, settings } = useWorkspace();
  const [drafts, setDrafts] = useState(() => seenFor(account.id));
  useEffect(() => {
    let left = false;
    const show = (found: readonly Draft[]) => { if (!left) setDrafts(found); };
    const reading = readUnfinished(account.id);
    void reading.then(show);
    // Her cakes don't wait for a phone that is slow to answer.
    void withLimit(reading, null, 200).then((found) => { if (!found && !left) setDrafts((old) => old ?? []); });
    return () => { left = true; };
    // Again when a save has cleared some.
  }, [account.id, cakes]);
  return useMemo(() => {
    const open = unfinishedOnly(drafts ?? [], cakes, settings).map(({ cake }) => cake);
    const stored = new Set(cakes.map(({ id }) => id));
    const fresh = open.filter(({ id, version }, index) => version === 0 && !stored.has(id)
      && open.findIndex((other) => other.id === id) === index);
    const changed = new Set(open.map(({ id }) => id));
    return { ready: drafts !== null, has: (id) => changed.has(id), fresh };
  }, [drafts, cakes, settings]);
}

export interface DraftKeeper {
  /**
   * With every change she makes. It is safe from that moment. `base` is the stored cake she
   * started from: pass it each time. A newer one moves the draft on to that version.
   */
  keep(cake: ShownCake, source: string, base?: Cake): void;
  /** She gives this version up. */
  drop(cake: ShownCake, source: string): Promise<void>;
  /** False when this phone can't keep it. */
  kept: boolean;
}

export function useDraft(): DraftKeeper {
  const { account } = useAccount();
  const [kept, setKept] = useState(true);
  return useMemo(() => ({
    kept,
    keep(cake, source, base) {
      const changedAt = now();
      noteSeen(account.id, { cake, source, changedAt, ...(base && { base }) }, { cake, source });
      void keepDraft(account.id, cake, source, changedAt, base).then(setKept);
    },
    drop: (cake, source) => dropUnfinished(account.id, cake, source),
  }), [kept, account.id]);
}
