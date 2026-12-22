// A safe place for what she is typing. Every change goes to two places at once:
// localStorage has it when the page goes away in the same moment, and IndexedDB has it
// when the whole browser is killed, which can lose the last half minute of localStorage.
// When it is read, the newest counts, wherever it is. That is why something dropped
// leaves a mark: an older copy in the other place must not come back.
import { delMany, keys } from 'idb-keyval';
import { onPhone } from './limit';
import { isObject } from './shape';
import { shelf } from './shelf';

/** What was there up to this time is gone. */
interface Gone {
  gone: true;
  at: string;
  /** When it was dropped. */
  since: number;
}

export interface Damaged {
  id: string;
  /** Of the cake, if that can still be read. */
  name?: string;
}

const DAY = 24 * 60 * 60 * 1000;

let last = 0;
/** The time, and always later than the one before. */
export function now(): string {
  last = Math.max(Date.now(), last + 1);
  return new Date(last).toISOString();
}

const isGone = (value: unknown): value is Gone =>
  isObject(value) && value.gone === true && typeof value.at === 'string';

function nameIn(value: unknown): string | undefined {
  const name = isObject(value) && isObject(value.cake) ? value.cake.name : undefined;
  return typeof name === 'string' ? name : undefined;
}

/** Nothing here throws, and nothing waits for ever for a storage that hangs. */
export function keptTwice<T>(name: string, table: string, isSound: (value: unknown) => value is T, timeOf: (value: T) => string) {
  const phone = onPhone(name, table);
  const shelfOf = (accountId: string) => shelf(`${name}/${accountId}/`);
  const at = (value: unknown) => (isGone(value) ? value.at : isSound(value) ? timeOf(value) : '');
  const gone = (time: string): Gone => ({ gone: true, at: time, since: Date.now() });

  /** Some work in one transaction. False when it wasn't done. */
  const write = (work: (rows: IDBObjectStore) => void): Promise<boolean> => phone(async (db) => {
    await db('readwrite', (rows) => new Promise<void>((resolve, reject) => {
      rows.transaction.oncomplete = () => resolve();
      rows.transaction.onabort = () => reject(rows.transaction.error);
      work(rows);
    }));
    return true;
  }, false);

  /** Leaves a mark in localStorage. When there is no room for it, the text itself must go. */
  function markShelf(accountId: string, id: string, mark: Gone) {
    if (!shelfOf(accountId).put(id, mark)) shelfOf(accountId).drop(id);
  }

  /** Without room for a mark in IndexedDB: the text itself, unless it is another one by now. */
  const erase = (key: string, which: (value: unknown) => boolean) => write((rows) => {
    const stored = rows.get(key);
    stored.onsuccess = () => { if (stored.result !== undefined && which(stored.result)) rows.delete(key); };
  });

  /** The mark in localStorage is no longer needed once IndexedDB has one. */
  function clearMark(accountId: string, id: string, time: string) {
    const shelved = shelfOf(accountId).get(id);
    if (isGone(shelved) && shelved.at === time) shelfOf(accountId).drop(id);
  }

  return {
    /** `now`: kept in this very moment. `later`: also in IndexedDB. */
    put(accountId: string, id: string, value: T): { now: boolean; later: Promise<boolean> } {
      return {
        now: shelfOf(accountId).put(id, value),
        later: write((rows) => rows.put(value, `${accountId}/${id}`)),
      };
    },

    /** `upTo`: only what is not newer than this. Without it, whatever is there. */
    async drop(accountId: string, id: string, upTo?: string): Promise<void> {
      const key = `${accountId}/${id}`;
      const mark = (value: unknown) => gone(upTo ?? (at(value) || now()));
      const isNewer = (value: unknown) => upTo !== undefined && at(value) > upTo;
      const shelved = shelfOf(accountId).get(id);
      const shelfMark = mark(shelved);
      if (!isNewer(shelved)) markShelf(accountId, id, shelfMark);
      const done = await write((rows) => {
        const stored = rows.get(key);
        stored.onsuccess = () => { if (!isNewer(stored.result)) rows.put(mark(stored.result), key); };
      });
      if (done) clearMark(accountId, id, shelfMark.at);
      // Not awaited: a phone that doesn't answer at all has taken its time already.
      else void erase(key, (value) => !isNewer(value));
    },

    /** Drops what `which` says, of the ids that begin with `start`, and returns those ids. */
    async dropWhere(accountId: string, start: string, which: (value: T) => boolean): Promise<string[]> {
      const dropped = new Map<string, string>();
      const drops = (value: unknown): value is T => isSound(value) && which(value);
      for (const { id, value } of shelfOf(accountId).all()) {
        if (!id.startsWith(start) || !drops(value)) continue;
        markShelf(accountId, id, gone(timeOf(value)));
        dropped.set(id, timeOf(value));
      }
      const prefix = `${accountId}/${start}`;
      const done = await write((rows) => {
        rows.openCursor(IDBKeyRange.bound(prefix, `${prefix}\uffff`)).onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cursor) return;
          const { value } = cursor;
          if (drops(value)) {
            const id = String(cursor.key).slice(accountId.length + 1);
            if (!dropped.has(id)) dropped.set(id, timeOf(value));
            cursor.update(gone(timeOf(value)));
          }
          cursor.continue();
        };
      });
      if (done) dropped.forEach((time, id) => clearMark(accountId, id, time));
      else dropped.forEach((_time, id) => void erase(`${accountId}/${id}`, drops));
      return [...dropped.keys()];
    },

    /** Changes the ones whose ids begin with `start`, where they are. What she types later counts as newer. */
    async changeWhere(accountId: string, start: string, change: (value: T) => T): Promise<void> {
      for (const { id, value } of shelfOf(accountId).all()) {
        if (id.startsWith(start) && isSound(value)) shelfOf(accountId).put(id, change(value));
      }
      const prefix = `${accountId}/${start}`;
      await write((rows) => {
        rows.openCursor(IDBKeyRange.bound(prefix, `${prefix}\uffff`)).onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cursor) return;
          if (isSound(cursor.value)) cursor.update(change(cursor.value));
          cursor.continue();
        };
      });
    },

    /** Newest first. `unreadable`: IndexedDB didn't answer, so there may be more. */
    async read(accountId: string): Promise<{ found: T[]; damaged: Damaged[]; unreadable: boolean }> {
      const prefix = `${accountId}/`;
      const stored = await phone((db) => db('readonly', (rows) => new Promise<Map<string, unknown>>((resolve, reject) => {
        const all = new Map<string, unknown>();
        rows.openCursor(IDBKeyRange.bound(prefix, `${prefix}\uffff`)).onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cursor) return;
          all.set(String(cursor.key).slice(prefix.length), cursor.value);
          cursor.continue();
        };
        rows.transaction.oncomplete = () => resolve(all);
        rows.transaction.onabort = () => reject(rows.transaction.error);
      })), null);
      // After IndexedDB, so that nothing she typed meanwhile is missed.
      const shelved = new Map(shelfOf(accountId).all().map(({ id, value }) => [id, value]));

      const found: T[] = [];
      const damaged: Damaged[] = [];
      const old: string[] = [];
      for (const id of new Set([...shelved.keys(), ...(stored?.keys() ?? [])])) {
        const early = shelved.get(id);
        const kept = stored?.get(id);
        const both = [early, kept].filter((value) => value !== undefined);
        const [newest] = both.filter((value) => isGone(value) || isSound(value))
          // What was dropped is gone, also when the copies are equally old.
          .sort((a, b) => at(b).localeCompare(at(a)) || Number(isGone(b)) - Number(isGone(a)));
        if (newest === undefined) damaged.push({ id, name: both.map(nameIn).find((one) => one !== undefined) });
        else if (!isGone(newest)) found.push(newest);
        else if (early === undefined && Date.now() - newest.since > DAY) old.push(prefix + id);
        // It was on its way when the page went away: from now on both have it.
        if (newest !== undefined && newest === early && stored && (kept === undefined || at(kept) !== at(early) || isGone(kept) !== isGone(early))) {
          void write((rows) => {
            const latest = rows.get(prefix + id);
            latest.onsuccess = () => { if (at(latest.result) <= at(newest)) rows.put(newest, prefix + id); };
          }).then((done) => { if (done && isGone(newest)) clearMark(accountId, id, newest.at); });
        }
      }
      if (old.length > 0) void phone((db) => delMany(old, db), undefined);
      return { found: found.sort((a, b) => timeOf(b).localeCompare(timeOf(a))), damaged, unreadable: stored === null };
    },

    /** She has heard that it is damaged. */
    forget(accountId: string, id: string): void {
      shelfOf(accountId).drop(id);
      void phone((db) => delMany([`${accountId}/${id}`], db), undefined);
    },

    /** For signing out: everything of this account, the damaged ones too. */
    async clear(accountId: string): Promise<void> {
      shelfOf(accountId).clear();
      await phone(async (db) => {
        await delMany((await keys<string>(db)).filter((key) => key.startsWith(`${accountId}/`)), db);
      }, undefined);
    },
  };
}
