// The changes on their way, kept in IndexedDB until the database has answered,
// and what became of the finished ones. Apart for every account.
// Nothing here throws, and nothing waits for ever for a storage that hangs.
import { del, delMany, entries, get, keys, type UseStore } from 'idb-keyval';
import type { Cake, Ingredient, Settings, ShownCake } from '../domain/types';
import type { Change } from './layers';
import { onPhone } from './limit';
import { isCake, isIngredient, isObject, isSettings } from './shape';

/** Why a change failed. `theirs` is null when the row was deleted elsewhere. */
export type Failure =
  | { kind: 'refused'; message: string }
  | { kind: 'changed-elsewhere'; theirs: Cake | Ingredient | Settings | null };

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

/** What is stored, sorted. Broken entries stay until `close(id)`. */
export interface Stored {
  entries: Entry[];
  finished: Map<string, Finished>;
  broken: Broken[];
}

export interface Outbox {
  /** Null when it can't be read, which doesn't mean that it is empty. */
  load(): Promise<Stored | null>;
  /** What another tab may have done with a change meanwhile. Null when it can't be read. */
  find(id: string): Promise<{ entry?: Entry; finished?: Finished } | null>;
  /** False when this phone can't keep it. `instead`: the change it replaces, which is then closed. */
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
    case 'cake': return isCake(value.cake);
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

  return {
    load: () => outbox(async (store) => {
      const stored: Stored = { entries: [], finished: new Map(), broken: [] };
      const old: string[] = [];
      for (const [key, value] of await entries<string, unknown>(store)) {
        if (key.startsWith(change(''))) {
          if (isEntry(value)) stored.entries.push(value);
          else stored.broken.push(remains(key.slice(change('').length), value));
        } else if (key.startsWith(done(''))) {
          if (isFinished(value)) stored.finished.set(key.slice(done('').length), value);
          else old.push(key);
        }
      }
      if (old.length > 0) await delMany(old, store);
      stored.entries.sort((a, b) => a.order - b.order);
      return stored;
    }, null),

    find: (id) => outbox(async (store) => ({
      entry: await get<Entry>(change(id), store), finished: await get<Finished>(done(id), store),
    }), null),

    put: (entry, instead) => outbox(async (store) => {
      await together(store, (rows) => {
        rows.put(entry, change(entry.id));
        if (instead) settle(rows, instead, closed());
      });
      return true;
    }, false),

    close: (id) => outbox(async (store) => {
      try {
        await together(store, (rows) => settle(rows, id, closed()));
      } catch {
        // No room for the note. The change itself must go, or its message would come back.
        await del(change(id), store);
      }
    }, undefined),

    finish: (id, result) => outbox((store) => together(store, (rows) => settle(rows, id, result)), undefined),

    clear: () => outbox(async (store) => {
      await delMany((await keys<string>(store)).filter((key) => key.startsWith(`${accountId}/`)), store);
    }, undefined),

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
