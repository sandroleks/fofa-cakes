// Each account's copy of the workspace on this device, in IndexedDB.
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient } from '@tanstack/react-query-persist-client';
import { del, get, keys, set } from 'idb-keyval';
import { withLimit } from './limit';
import { isWorkspace } from './shape';

const PREFIX = 'fofa-cache/';

/** The one account whose copy may be written. A late write for another is dropped. */
let owner: string | null = null;

export function closeCache(): void {
  owner = null;
}

/** False once this account's copy is being removed, so a late reply leaves no trace. */
export function ownsCache(accountId: string): boolean {
  return owner === accountId;
}

/** Deletes every copy except the one of `keep`. */
export async function purgeCaches(keep: string | null): Promise<void> {
  owner = keep;
  const purge = async () => {
    const found = await keys();
    const others = found.filter((key) => typeof key === 'string' && key.startsWith(PREFIX) && key !== `${PREFIX}${keep}`);
    await Promise.all(others.map((key) => del(key)));
  };
  await withLimit(purge(), undefined);
}

/**
 * A query whose refresh failed still holds good data, and react-query would
 * otherwise leave it out. An empty result is never written over a full copy.
 */
function serialize({ clientState, ...rest }: PersistedClient): string {
  if (clientState.queries.length === 0) return '';
  const queries = clientState.queries.map((query) => ({
    ...query,
    state: { ...query.state, status: 'success' as const, error: null, fetchStatus: 'idle' as const },
  }));
  return JSON.stringify({ ...rest, clientState: { ...clientState, queries } });
}

/** False for a copy that is damaged, or from a version with another shape. */
function sound(stored: string): boolean {
  try {
    const client = JSON.parse(stored) as PersistedClient;
    return typeof client.timestamp === 'number' && Array.isArray(client.clientState.mutations)
      && client.clientState.queries.every((query) => Array.isArray(query.queryKey) && isWorkspace(query.state.data));
  } catch {
    return false;
  }
}

export function cachePersister(accountId: string) {
  owner = accountId;
  return createAsyncStoragePersister({
    key: `${PREFIX}${accountId}`,
    throttleTime: 100,
    serialize,
    storage: {
      getItem: async (key) => {
        // `async`, because without storage these throw before there is a promise.
        const stored = await withLimit((async () => get<string>(key))(), undefined);
        if (stored === undefined || sound(stored)) return stored;
        await withLimit((async () => del(key))(), undefined);
        return undefined;
      },
      setItem: async (key, value: string) => {
        if (value && owner === accountId) await set(key, value);
      },
      removeItem: (key) => withLimit((async () => del(key))(), undefined),
    },
  });
}
