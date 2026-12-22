// A phone for the saver's tests: what stays on it when the app is closed, and
// what two tabs share. Every step can be watched or made to fail.
import type { Broken, Entry, Finished, Outbox } from '../../src/data/outbox';
import { sameCake } from '../../src/domain/recipe';
import type { Cake, ShownCake } from '../../src/domain/types';

export interface KeptDraft { cake: ShownCake; source: string; changedAt: string; base?: Cake }

export function phone() {
  const entries = new Map<string, Entry>();
  const finished = new Map<string, Finished>();
  const broken: Broken[] = [];
  const drafts = new Map<string, KeptDraft>();
  /** What was written, in order. */
  const steps: string[] = [];
  /** Set these to make the phone refuse. */
  const refuses = { outbox: false, drafts: false, reading: false };
  /** What `hold` keeps until `put` is done. */
  const held = new Map<string, { entry: Entry; instead?: string }>();
  let turn: Promise<unknown> = Promise.resolve();

  function close(id: string) {
    entries.delete(id);
    finished.set(id, { closed: true, at: Date.now() });
    const at = broken.findIndex((item) => item.id === id);
    if (at !== -1) broken.splice(at, 1);
  }

  const outbox: Outbox = {
    hold: (entry, instead) => {
      steps.push('hold');
      held.set(entry.id, structuredClone({ entry, instead }));
    },
    load: async () => {
      if (refuses.reading) return { entries: [], finished: new Map(), broken: [], unreadable: true };
      for (const { entry, instead } of [...held.values()]) await outbox.put(entry, instead);
      return {
        entries: structuredClone([...entries.values()]).sort((a, b) => a.order - b.order),
        finished: new Map(finished), broken: [...broken],
      };
    },
    find: async (id) => (refuses.reading ? null : { entry: structuredClone(entries.get(id)), finished: finished.get(id) }),
    put: async (entry, instead) => {
      if (refuses.outbox) return false;
      held.delete(entry.id);
      steps.push(entry.failed ? 'failed' : 'put');
      entries.set(entry.id, structuredClone(entry));
      if (instead) close(instead);
      return true;
    },
    close: async (id) => {
      steps.push('close');
      close(id);
    },
    finish: async (id, result) => {
      steps.push('finish');
      entries.delete(id);
      finished.set(id, result);
    },
    clear: async () => { entries.clear(); finished.clear(); held.clear(); },
    inTurn: (work) => {
      const mine = turn.then(work);
      turn = mine.catch(() => {});
      return mine;
    },
  };
  return {
    /** A tab that was closed in the middle of something no longer has the turn. */
    closeTab: () => { turn = Promise.resolve(); },
    outbox, entries, finished, broken, steps, refuses,
    drafts: {
      keep: async (cake: ShownCake, source: string, changedAt: string) => {
        if (refuses.drafts) return false;
        steps.push('draft');
        drafts.set(`${cake.id}/${source}`, structuredClone({ cake, source, changedAt }));
        return true;
      },
      dropIfSame: async (cakeId: string, cake: ShownCake) => {
        const same = [...drafts.values()].filter((draft) => draft.cake.id === cakeId && sameCake(draft.cake, cake));
        same.forEach((draft) => drafts.delete(`${cakeId}/${draft.source}`));
        return same.map((draft) => draft.source);
      },
      change: async (cakeId: string, change: (draft: KeptDraft) => KeptDraft) => {
        drafts.forEach((draft, id) => { if (draft.cake.id === cakeId) drafts.set(id, structuredClone(change(draft))); });
      },
      drop: async (cakeId: string, source: string) => { drafts.delete(`${cakeId}/${source}`); },
    },
    /** The cakes kept as drafts, in the order they were kept. */
    kept: () => [...drafts.values()].map((draft) => draft.cake),
    keptDrafts: drafts,
  };
}
