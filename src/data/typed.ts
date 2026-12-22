// Prices she is still typing, on this phone. Every key goes to two places at once:
// localStorage has it when the page goes away in the same moment, and IndexedDB has it
// when the whole browser is killed, which can lose the last half minute of localStorage.
// At the start the newer of the two counts. That is also why something dropped leaves a
// mark in IndexedDB: an old text in localStorage must not come back.
import { delMany, entries, keys } from 'idb-keyval';
import { canBePrice } from '../domain/price';
import type { ShownCake } from '../domain/types';
import { onPhone } from './limit';
import { isCake, isObject } from './shape';
import { shelf } from './shelf';

export interface Typed {
  /** As it was when she began, so that a change made elsewhere since then is noticed. */
  cake: ShownCake;
  price: number;
  /** Also tells one text from another: no two from this tab are the same. */
  at: string;
}

/** What is stored for a cake whose text was dropped. */
interface Gone {
  gone: true;
  at: string;
}

const DAY = 24 * 60 * 60 * 1000;
const typedPrices = onPhone('fofa-typed', 'typed');
const typedOn = (accountId: string) => shelf(`fofa-typed/${accountId}/`);

let last = 0;
/** Always later than the one before. */
function now(): string {
  last = Math.max(Date.now(), last + 1);
  return new Date(last).toISOString();
}

/**
 * Null when there would be nothing to ask about: an empty field, what can't be a
 * price, and the price the cake has already.
 */
export function typedNow(cake: ShownCake, price: number | null): Typed | null {
  if (price === null || !Number.isFinite(price) || !canBePrice(price) || price === cake.myPrice) return null;
  return { cake, price, at: now() };
}

/** Whether IndexedDB took the last one. Known a moment too late, so it speaks for the next. */
let took = false;

/** False when this phone can't keep it. */
export function keepTyped(accountId: string, typed: Typed): boolean {
  void typedPrices(async (db) => {
    await db('readwrite', (rows) => done(rows, () => rows.put(typed, `${accountId}/${typed.cake.id}`)));
    return true;
  }, false).then((kept) => { took = kept; });
  return typedOn(accountId).put(typed.cake.id, typed) || took;
}

/** Drops just this text, and not a newer one that another tab has put in its place. */
export function dropTyped(accountId: string, { cake, at }: Typed): void {
  const shelved = typedOn(accountId);
  const isOther = (value: unknown) => isObject(value) && typeof value.at === 'string' && value.at !== at;
  if (!isOther(shelved.get(cake.id))) shelved.drop(cake.id);
  const key = `${accountId}/${cake.id}`;
  void typedPrices((db) => db('readwrite', (rows) => done(rows, () => {
    const stored = rows.get(key);
    stored.onsuccess = () => { if (!isOther(stored.result)) rows.put({ gone: true, at: now() } satisfies Gone, key); };
  })), undefined);
}

export interface Damaged {
  cakeId: string;
  name?: string;
}

/** Newest first, and what can't be read any more. */
export async function readTyped(accountId: string): Promise<{ typed: Typed[]; damaged: Damaged[] }> {
  const shelved = new Map(typedOn(accountId).all().map(({ id, value }) => [id, value]));
  const prefix = `${accountId}/`;
  const stored = new Map(await typedPrices(async (db) =>
    (await entries<string, unknown>(db)).filter(([key]) => key.startsWith(prefix))
      .map(([key, value]): [string, unknown] => [key.slice(prefix.length), value]), []));

  const typed: Typed[] = [];
  const damaged: Damaged[] = [];
  const old: string[] = [];
  for (const cakeId of new Set([...shelved.keys(), ...stored.keys()])) {
    const both = [shelved.get(cakeId), stored.get(cakeId)].filter((value) => value !== undefined);
    const [newest] = both.filter((value) => isTyped(value) || isGone(value)).sort((a, b) => b.at.localeCompare(a.at));
    if (!newest) damaged.push({ cakeId, name: both.map(nameIn).find((name) => name !== undefined) });
    else if (isTyped(newest)) typed.push(newest);
    else if (!shelved.has(cakeId) && Date.now() - Date.parse(newest.at) > DAY) old.push(prefix + cakeId);
  }
  if (old.length > 0) void typedPrices((db) => delMany(old, db), undefined);
  return { typed: typed.sort((a, b) => b.at.localeCompare(a.at)), damaged };
}

export function dropDamaged(accountId: string, cakeId: string): void {
  typedOn(accountId).drop(cakeId);
  void typedPrices((db) => delMany([`${accountId}/${cakeId}`], db), undefined);
}

/** For signing out. */
export async function dropAllTyped(accountId: string): Promise<void> {
  typedOn(accountId).clear();
  await typedPrices(async (db) => {
    await delMany((await keys<string>(db)).filter((key) => key.startsWith(`${accountId}/`)), db);
  }, undefined);
}

function done(rows: IDBObjectStore, work: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    work();
    rows.transaction.oncomplete = () => resolve();
    rows.transaction.onabort = () => reject(rows.transaction.error);
  });
}

function isTyped(value: unknown): value is Typed {
  return isObject(value) && isCake(value.cake) && typeof value.price === 'number' && typeof value.at === 'string';
}

function isGone(value: unknown): value is Gone {
  return isObject(value) && value.gone === true && typeof value.at === 'string';
}

function nameIn(value: unknown): string | undefined {
  const name = isObject(value) && isObject(value.cake) ? value.cake.name : undefined;
  return typeof name === 'string' ? name : undefined;
}
