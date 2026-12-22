// Unsaved versions of cakes, kept on this phone. One cake can have several: the
// one from the editor, and one for each change that failed.
import { del, delMany, entries, keys, set } from 'idb-keyval';
import type { ShownCake } from '../domain/types';
import { onPhone } from './limit';
import { isCake, isObject } from './shape';

export interface Draft {
  /** `version` is the one she started from; 0 is a new cake. */
  cake: ShownCake;
  /** When she made the change. */
  changedAt: string;
  /** `edit` for the editor, or the id of the change that failed (also `cake.after`). */
  source: string;
}

// Nothing here throws, and nothing waits for ever for a storage that hangs.
const drafts = onPhone('fofa-drafts', 'drafts');
const key = (accountId: string, cakeId: string, source: string) => `${accountId}/${cakeId}/${source}`;

/** False when this phone can't keep it: the caller must say so. */
export function keepDraft(
  accountId: string, cake: ShownCake, source = 'edit', changedAt = new Date().toISOString(),
): Promise<boolean> {
  return drafts(async (store) => {
    await set(key(accountId, cake.id, source), { cake, changedAt, source } satisfies Draft, store);
    return true;
  }, false);
}

export function dropDraft(accountId: string, cakeId: string, source = 'edit'): Promise<void> {
  // When storage fails nothing was kept, so there is nothing to drop.
  return drafts((store) => del(key(accountId, cakeId, source), store), undefined);
}

/** Newest first. Damaged ones are skipped, never deleted. Empty when storage fails. */
export async function allDrafts(accountId: string): Promise<Draft[]> {
  return (await readDrafts(accountId))?.drafts ?? [];
}

/** The drafts of one cake, newest first. */
export async function draftsFor(accountId: string, cakeId: string): Promise<Draft[]> {
  return (await allDrafts(accountId)).filter((draft) => draft.cake.id === cakeId);
}

/** Also says how many can't be read. Null when storage fails. */
export function readDrafts(accountId: string): Promise<{ drafts: Draft[]; damaged: number } | null> {
  return drafts(async (store) => {
    const found = (await entries<string, unknown>(store)).filter(([id]) => id.startsWith(`${accountId}/`));
    const sound = found.map(([, value]) => value).filter(isDraft);
    return {
      drafts: sound.sort((a, b) => b.changedAt.localeCompare(a.changedAt)),
      damaged: found.length - sound.length,
    };
  }, null);
}

/** For signing out: every draft of this account goes, the damaged ones too. */
export function dropAllDrafts(accountId: string): Promise<void> {
  return drafts(async (store) => {
    await delMany((await keys<string>(store)).filter((id) => id.startsWith(`${accountId}/`)), store);
  }, undefined);
}

function isDraft(value: unknown): value is Draft {
  return isObject(value) && isCake(value.cake) && typeof value.changedAt === 'string' && typeof value.source === 'string';
}
