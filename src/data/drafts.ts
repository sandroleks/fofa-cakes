import { createStore, del, entries, get, set } from 'idb-keyval';
import type { Cake } from '../domain/types';

/** An unsaved edit. `cake.version` is the version she started from; 0 is a new cake. */
export interface Draft {
  cake: Cake;
  changedAt: string;
}

const store = createStore('fofa-drafts', 'drafts');
const key = (accountId: string, cakeId: string) => `${accountId}/${cakeId}`;

export function keepDraft(accountId: string, cake: Cake): Promise<void> {
  return set(key(accountId, cake.id), { cake, changedAt: new Date().toISOString() } satisfies Draft, store);
}

export function findDraft(accountId: string, cakeId: string): Promise<Draft | undefined> {
  return get<Draft>(key(accountId, cakeId), store);
}

export function dropDraft(accountId: string, cakeId: string): Promise<void> {
  return del(key(accountId, cakeId), store);
}

/** Newest first. */
export async function allDrafts(accountId: string): Promise<Draft[]> {
  const found = await entries<string, Draft>(store);
  return found
    .filter(([id]) => id.startsWith(`${accountId}/`))
    .map(([, draft]) => draft)
    .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
}
