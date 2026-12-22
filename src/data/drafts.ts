import { createStore, del, entries, get, set, type UseStore } from 'idb-keyval';
import type { ShownCake } from '../domain/types';
import { withLimit } from './limit';

/** An unsaved edit. `cake.version` is the version she started from; 0 is a new cake. */
export interface Draft {
  cake: ShownCake;
  changedAt: string;
}

/** Opened on first use, so a phone that refuses storage only fails when a draft is touched. */
let store: UseStore | undefined;
const drafts = (): UseStore => (store ??= createStore('fofa-drafts', 'drafts'));
const key = (accountId: string, cakeId: string) => `${accountId}/${cakeId}`;

// Nothing here throws, and nothing waits for ever for a storage that hangs.

/** False when this phone can't keep the edit: the caller must say so. */
export function keepDraft(accountId: string, cake: ShownCake): Promise<boolean> {
  return withLimit((async () => {
    await set(key(accountId, cake.id), { cake, changedAt: new Date().toISOString() } satisfies Draft, drafts());
    return true;
  })(), false);
}

export function findDraft(accountId: string, cakeId: string): Promise<Draft | undefined> {
  return withLimit((async () => get<Draft>(key(accountId, cakeId), drafts()))(), undefined);
}

export function dropDraft(accountId: string, cakeId: string): Promise<void> {
  // When storage fails nothing was kept, so there is nothing to drop.
  return withLimit((async () => del(key(accountId, cakeId), drafts()))(), undefined);
}

/** Newest first. Empty when storage fails. */
export function allDrafts(accountId: string): Promise<Draft[]> {
  return withLimit((async () => {
    const found = await entries<string, Draft>(drafts());
    return found
      .filter(([id]) => id.startsWith(`${accountId}/`))
      .map(([, draft]) => draft)
      .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  })(), []);
}
