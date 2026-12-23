// The changes on their way, kept in IndexedDB until the database has answered,
// and what became of the finished ones. Apart for every account.
// Nothing here throws, and nothing waits for ever for a storage that hangs.
import { del, delMany, entries, get, keys, type UseStore } from 'idb-keyval';
import type { Cake, Ingredient, Settings, ShownCake } from '../domain/types';
import type { Change } from './layers';
import { onPhone } from './limit';
import { isCake, isIngredient, isObject, isSettings } from './shape';
import { shelf } from './shelf';

/** Why a change failed. `theirs` is null when the row was deleted: elsewhere, or `byHer`. */
export type Failure =
  | { kind: 'refused'; message: string }
  | { kind: 'changed-elsewhere'; theirs: Cake | Ingredient | Settings | null; byHer?: true };

export interface Entry {
  id: string;
  /** Changes are sent in this order. */
  order: number;
  at: string;
  /** What to call it in a message. */
  name: string;
  change: Change;
  /** It is no longer sent, and stays until she has seen the message. `draft`: her cake is kept as one. */
  failed?: Failure & { draft: boolean };
}

/** A note about a change that left the outbox: it was saved, or failed and she has closed the message. */
export interface Finished {
  /** What its cake got, so that copies marked with it can be settled. */
  version?: number;
  closed?: true;
  at: number;
}

/** What is left of an entry that can't be read. `cake` when that is still whole. */
export interface Broken {
  id: string;
  name?: string;
  cake?: ShownCake;
}

/**
 * What is stored, sorted. Broken entries stay until `close(id)`. `unreadable`: there
 * may be more, because the phone didn't answer.
 */
export interface Stored {
  entries: Entry[];
  finished: Map<string, Finished>;
  broken: Broken[];
  unreadable?: boolean;
}

export interface Outbox {
  /**
   * Keeps a change in this very moment, until `put` has: the page can go away before
   * that is done. `put`, `close` and `finish` end it.
   */
  hold(entry: Entry, instead?: string): void;
  load(): Promise<Stored>;
  /** What another tab may have done with a change meanwhile. Null when it can't be read. */
  find(id: string): Promise<{ entry?: Entry; finished?: Finished } | null>;
  /**
   * False when this phone can't keep it. `instead`: the change it replaces, which is
   * then closed. One that has left the outbox already doesn't come back.
   */
  put(entry: Entry, instead?: string): Promise<boolean>;
  /** Removes a change that won't be sent any more, and leaves a note for other tabs. */
  close(id: string): Promise<void>;
  /** Removes a change that was saved, and keeps its result. */
  finish(id: string, result: Finished): Promise<void>;
  /** Forgets everything of this account. */
  clear(): Promise<void>;
  /** Runs while no other tab does the same. Undefined when the turn doesn't come within `limit`. */
  inTurn<T>(work: () => Promise<T>, limit: number): Promise<T | undefined>;
}

const KEPT_FOR = 60 * 24 * 60 * 60 * 1000;

function isChange(value: unknown): value is Change {
  if (!isObject(value)) return false;
  switch (value.type) {
    case 'cake':
      // `was` holds a few fields of a cake.
      return isCake(value.cake) && (value.was === undefined || (isObject(value.was) && isCake({ ...value.cake, ...value.was })));
    case 'ingredient': return isIngredient(value.item) && (value.from === null || isIngredient(value.from));
    case 'settings': return isSettings(value.settings) && isSettings(value.from);
    case 'remove':
      return typeof value.id === 'string' && (value.from === null
        || (value.kind === 'cakes' ? isCake(value.from) : value.kind === 'ingredients' && isIngredient(value.from)));
    case 'restore':
      return typeof value.id === 'string' && (value.kind === 'cakes' || value.kind === 'ingredients')
        && (value.cake === undefined || isCake(value.cake));
    default: return false;
  }
}

function isEntry(value: unknown): value is Entry {
  return isObject(value) && typeof value.id === 'string' && typeof value.order === 'number'
    && typeof value.at === 'string' && typeof value.name === 'string' && isChange(value.change)
    && (value.failed === undefined || isObject(value.failed));
}

function remains(id: string, value: unknown): Broken {
  const cake = isObject(value) && isObject(value.change) ? value.change.cake : undefined;
  if (isCake(cake)) return { id, name: cake.name, cake };
  return { id, name: isObject(cake) && typeof cake.name === 'string' ? cake.name : undefined };
}

function isFinished(value: unknown): value is Finished {
  return isObject(value) && typeof value.at === 'number' && Date.now() - value.at < KEPT_FOR
    && (value.version === undefined || typeof value.version === 'number');
}

const outbox = onPhone('fofa-outbox', 'changes');

/** Several writes, all of them or none. */
const together = (store: UseStore, work: (rows: IDBObjectStore) => void) =>
  store('readwrite', (rows) => new Promise<void>((resolve, reject) => {
    work(rows);
    rows.transaction.oncomplete = () => resolve();
    rows.transaction.onabort = () => reject(rows.transaction.error);
  }));

export function deviceOutbox(accountId: string): Outbox {
  const change = (id: string) => `${accountId}/change/${id}`;
  const done = (id: string) => `${accountId}/done/${id}`;
  const settle = (rows: IDBObjectStore, id: string, result: Finished) => {
    rows.put(result, done(id));
    rows.delete(change(id));
  };
  const closed = (): Finished => ({ closed: true, at: Date.now() });

  const held = shelf(`fofa-outbox/${accountId}/`);
  const store = (entry: Entry, instead?: string) => outbox(async (db) => {
    await together(db, (rows) => {
      rows.put(entry, change(entry.id));
      const note = rows.get(done(entry.id));
      note.onsuccess = () => { if (note.result) rows.delete(change(entry.id)); };
      if (instead) settle(rows, instead, closed());
    });
    held.drop(entry.id);
    return true;
  }, false);
  const settleOn = async (id: string, note: Finished) => {
    await outbox(async (db) => {
      try {
        await together(db, (rows) => settle(rows, id, note));
      } catch {
        // No room for the note. The change itself must go, or it would be sent or told again.
        await del(change(id), db);
      }
    }, undefined);
    held.drop(id);
  };
  const heldNow = () => held.all().map(({ id, value }) => (isObject(value) && isEntry(value.entry)
    ? { entry: value.entry, instead: typeof value.instead === 'string' ? value.instead : undefined }
    : { broken: remains(id, isObject(value) ? value.entry : undefined) }));

  return {
    hold: (entry, instead) => void held.put(entry.id, { entry, instead }),

    async load() {
      // First what was only held when the page went away. A change is held before it
      // is written, so it can't be missed on its way from one to the other.
      for (const { entry, instead } of heldNow()) if (entry && !(await store(entry, instead))) break;
      const stored: Stored = await outbox(async (db) => {
        const found: Stored = { entries: [], finished: new Map(), broken: [] };
        const old: string[] = [];
        for (const [key, value] of await entries<string, unknown>(db)) {
          if (key.startsWith(change(''))) {
            if (isEntry(value)) found.entries.push(value);
            else found.broken.push(remains(key.slice(change('').length), value));
          } else if (key.startsWith(done(''))) {
            if (isFinished(value)) found.finished.set(key.slice(done('').length), value);
            else old.push(key);
          }
        }
        if (old.length > 0) await delMany(old, db);
        return found;
      }, { entries: [], finished: new Map(), broken: [], unreadable: true });
      // What IndexedDB doesn't take stays held.
      for (const { entry, instead, broken } of heldNow()) {
        if (broken) stored.broken.push(broken);
        else if (entry && !stored.finished.has(entry.id)) {
          stored.entries = [...stored.entries.filter(({ id }) => id !== entry.id && id !== instead), entry];
        }
      }
      stored.entries.sort((a, b) => a.order - b.order);
      return stored;
    },

    find: (id) => outbox(async (db) => ({
      entry: await get<Entry>(change(id), db) ?? heldNow().find(({ entry }) => entry?.id === id)?.entry,
      finished: await get<Finished>(done(id), db),
    }), null),

    put: async (entry, instead) => (await store(entry, instead)) || held.put(entry.id, { entry, instead }),

    async close(id) {
      await settleOn(id, closed());
    },

    async finish(id, result) {
      await settleOn(id, result);
    },

    async clear() {
      held.clear();
      await outbox(async (db) => {
        await delMany((await keys<string>(db)).filter((key) => key.startsWith(`${accountId}/`)), db);
      }, undefined);
    },

    async inTurn(work, limit) {
      // Without locks, two tabs may send the same change. The versions still protect her cakes.
      if (!('locks' in navigator)) return work();
      let turn = false;
      try {
        return await navigator.locks.request(`fofa-outbox/${accountId}`, { signal: AbortSignal.timeout(limit) }, () => {
          turn = true;
          return work();
        });
      } catch (problem) {
        if (turn) throw problem;
        return undefined;
      }
    },
  };
}
