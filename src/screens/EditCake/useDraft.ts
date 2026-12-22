// Her unfinished recipes on this phone: 400 ms after the last letter, and in the same moment when
// the page goes away. A write to IndexedDB that has only just begun is lost then, so the last
// letters also go to localStorage, and from there to the other drafts at the next look.
//
// Only she discards a draft. What a save makes pointless is cleared by the saver.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { allDrafts, dropDraft, keepDraft, type Draft } from '../../data/drafts';
import { withLimit } from '../../data/limit';
import { isCake, isObject } from '../../data/shape';
import { shelf } from '../../data/shelf';
import { useAccount, useWorkspace } from '../../data/store';
import { newCake, sameCake } from '../../domain/recipe';
import type { Cake, Settings, ShownCake } from '../../domain/types';

const PAUSE = 400;

const lastLetters = (accountId: string) => shelf(`fofa-editing/${accountId}/`);
const place = ({ cake, source }: Pick<Draft, 'cake' | 'source'>) => `${cake.id}/${source}`;

// JSON turns NaN into null, and an unfinished field would come back as an empty one.
const NAN = '\u0000NaN';
const pack = (draft: Draft) => JSON.stringify(draft, (_key, value: unknown) => (Number.isNaN(value) ? NAN : value));
function unpack(value: unknown): Draft | null {
  if (typeof value !== 'string') return null;
  try {
    const draft: unknown = JSON.parse(value, (_key, part: unknown) => (part === NAN ? Number.NaN : part));
    return isObject(draft) && isCake(draft.cake) && typeof draft.changedAt === 'string' && typeof draft.source === 'string'
      ? draft as unknown as Draft : null;
  } catch {
    return null;
  }
}

/** What the phone held at the last look, so that a screen can show it in its first moment. */
let seen: { accountId: string; drafts: readonly Draft[] } | null = null;
const seenFor = (accountId: string) => (seen?.accountId === accountId ? seen.drafts : null);
function noteSeen(accountId: string, put: Draft | null, away: Pick<Draft, 'cake' | 'source'>) {
  const drafts = seenFor(accountId);
  if (!drafts) return;
  const others = drafts.filter((other) => place(other) !== place(away));
  seen = { accountId, drafts: put ? [put, ...others] : others };
}

/** Every draft of hers, newest first, with the letters typed just before the page went away. */
export async function readUnfinished(accountId: string): Promise<Draft[]> {
  const letters = lastLetters(accountId);
  const drafts = await allDrafts(accountId);
  const late = letters.all().map(({ id, value }) => ({ id, value, draft: unpack(value) })).filter(({ draft }) => draft !== null);
  for (const { id, value, draft } of late as { id: string; value: unknown; draft: Draft }[]) {
    const at = drafts.findIndex((other) => place(other) === place(draft));
    const isNewer = at < 0 || drafts[at]!.changedAt < draft.changedAt;
    if (isNewer) {
      if (at >= 0) drafts.splice(at, 1);
      drafts.unshift(draft);
    }
    // It stays where it is until the drafts have it.
    if ((!isNewer || await keepDraft(accountId, draft.cake, draft.source, draft.changedAt))
      && letters.all().find((other) => other.id === id)?.value === value) letters.drop(id);
  }
  drafts.sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  seen = { accountId, drafts };
  return drafts;
}

/** She gives a version up, before it was opened. */
export async function dropUnfinished(accountId: string, cake: ShownCake, source: string): Promise<void> {
  noteSeen(accountId, null, { cake, source });
  lastLetters(accountId).drop(place({ cake, source }));
  await dropDraft(accountId, cake.id, source);
}

/** For signing out. */
export function dropLastLetters(accountId: string): void {
  seen = null;
  lastLetters(accountId).clear();
}

/**
 * The drafts that hold something she would lose, each version once. A save that failed leaves the
 * same version twice: here, and where the saver keeps it. `cake` is then the saver's, whose mark
 * lets the next save clear both.
 */
export function unfinishedOnly(drafts: readonly Draft[], cakes: readonly Cake[], settings: Settings): Draft[] {
  const open = drafts.filter(({ cake, source }) => {
    // The cake page keeps a price that waits for the connection there: that is finished.
    if (source === 'price') return false;
    const stored = cakes.find(({ id }) => id === cake.id);
    return !sameCake(cake, stored ?? newCake(cake.id, settings));
  });
  return open.flatMap((draft, index) => {
    const same = twins(draft, open);
    if (open.indexOf(same[0]!) < index) return [];
    const own = same.find(({ source }) => source === 'edit');
    const failed = same.find(({ source }) => source !== 'edit');
    return own && failed ? [{ ...own, cake: failed.cake }] : [draft];
  });
}

/** The drafts that hold just the same version of the same cake. */
export const twins = ({ cake }: Draft, drafts: readonly Draft[]): Draft[] =>
  drafts.filter((other) => other.source !== 'price' && other.cake.id === cake.id && sameCake(other.cake, cake));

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
    void withLimit(reading, null, 200).then((found) => { if (!found && !left) setDrafts((now) => now ?? []); });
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
  /** With every change she makes. */
  keep(cake: ShownCake, source: string): void;
  /** Now rather than after a pause. */
  flush(): void;
  /** She gives this version up. */
  drop(cake: ShownCake, source: string): Promise<void>;
  /** False when this phone can't keep it. */
  kept: boolean;
}

export function useDraft(): DraftKeeper {
  const { account } = useAccount();
  const [kept, setKept] = useState(true);
  const waiting = useRef<{ draft: Draft; timer: number } | null>(null);
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  const write = useCallback((leaving: boolean) => {
    if (!waiting.current) return;
    const { draft, timer } = waiting.current;
    waiting.current = null;
    window.clearTimeout(timer);
    const letters = lastLetters(account.id);
    const packed = pack(draft);
    noteSeen(account.id, draft, draft);
    const isThere = leaving && letters.put(place(draft), packed);
    writing.current = keepDraft(account.id, draft.cake, draft.source, draft.changedAt).then((stored) => {
      if (stored && letters.all().find(({ id }) => id === place(draft))?.value === packed) letters.drop(place(draft));
      // The other place will do when this phone refuses the first.
      setKept(stored || isThere || letters.put(place(draft), packed));
    });
  }, [account.id]);

  useEffect(() => {
    const leave = () => { if (document.visibilityState === 'hidden') write(true); };
    const go = () => write(true);
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('pagehide', go);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('pagehide', go);
      write(true);
    };
  }, [write]);

  return useMemo(() => ({
    kept,
    keep(cake, source) {
      window.clearTimeout(waiting.current?.timer);
      waiting.current = {
        draft: { cake, source, changedAt: new Date().toISOString() },
        timer: window.setTimeout(() => write(false), PAUSE),
      };
    },
    flush: () => write(false),
    async drop(cake, source) {
      window.clearTimeout(waiting.current?.timer);
      waiting.current = null;
      // After a write that is still on its way, or that would bring it back.
      await writing.current;
      await dropUnfinished(account.id, cake, source);
    },
  }), [kept, write, account.id]);
}
