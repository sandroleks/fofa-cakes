import { createStore, del, entries, get, set, type UseStore } from 'idb-keyval';
import type { Cake } from '../domain/types';

/** An unsaved edit. `cake.version` is the version she started from; 0 is a new cake. */
export interface Draft {
  cake: Cake;
  changedAt: string;
}

/** Opened on first use, so a phone that refuses storage only fails when a draft is touched. */
let store: UseStore | undefined;
const drafts = (): UseStore => (store ??= createStore('fofa-drafts', 'drafts'));
const key = (accountId: string, cakeId: string) => `${accountId}/${cakeId}`;

/** False when this phone can't keep the edit: the caller must say so. */
export async function keepDraft(accountId: string, cake: Cake): Promise<boolean> {
  try {
    await set(key(accountId, cake.id), { cake, changedAt: new Date().toISOString() } satisfies Draft, drafts());
    return true;
  } catch {
    return false;
  }
}

export async function findDraft(accountId: string, cakeId: string): Promise<Draft | undefined> {
  try {
    return await get<Draft>(key(accountId, cakeId), drafts());
  } catch {
    return undefined;
  }
}

export async function dropDraft(accountId: string, cakeId: string): Promise<void> {
  try {
    await del(key(accountId, cakeId), drafts());
  } catch {
    // Storage refused: nothing was kept, so there is nothing to drop.
  }
}

/** Newest first. Empty when storage is refused. */
export async function allDrafts(accountId: string): Promise<Draft[]> {
  try {
    const found = await entries<string, Draft>(drafts());
    return found
      .filter(([id]) => id.startsWith(`${accountId}/`))
      .map(([, draft]) => draft)
      .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  } catch {
    return [];
  }
}
