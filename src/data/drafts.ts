// Unsaved versions of cakes, kept on this phone (see twice.ts). One cake can have
// several: the one from the editor, and one for each change that failed.
import { newCake, sameCake } from '../domain/recipe';
import type { Cake, Settings, ShownCake } from '../domain/types';
import { isCake, isObject } from './shape';
import { keptTwice, now, type Damaged } from './twice';

export interface Draft {
  /** `version` is the one she started from; 0 is a new cake. */
  cake: ShownCake;
  /** The stored cake her edit started from, when the editor kept it. */
  base?: Cake;
  /** When she made the change. */
  changedAt: string;
  /** `edit` for the editor, or the id of the change that failed (also `cake.after`). */
  source: string;
}

const place = keptTwice('fofa-drafts', 'drafts', isDraft, ({ changedAt }) => changedAt);
const idOf = (cakeId: string, source: string) => `${cakeId}/${source}`;

/**
 * Call it with every change she makes: it is safe from the moment of the call. False
 * when this phone can't keep it: the caller must say so.
 */
export async function keepDraft(
  accountId: string, cake: ShownCake, source = 'edit', changedAt = now(), base?: Cake,
): Promise<boolean> {
  // In one piece, so that neither is ever there without the other.
  const kept = place.put(accountId, idOf(cake.id, source), { cake, changedAt, source, ...(base && { base }) });
  return (await kept.later) || kept.now;
}

/** Gone from the moment of the call. */
export function dropDraft(accountId: string, cakeId: string, source = 'edit'): Promise<void> {
  return place.drop(accountId, idOf(cakeId, source));
}

/**
 * After a save: drops the drafts of a cake that hold just what was saved, and says
 * which. Looking and dropping are one step, so what she typed meanwhile stays.
 */
export async function dropIfSame(accountId: string, cakeId: string, saved: ShownCake): Promise<string[]> {
  const start = idOf(cakeId, '');
  const dropped = await place.dropWhere(accountId, start, ({ cake }) => sameCake(cake, saved));
  return dropped.map((id) => id.slice(start.length));
}

/** What she changed of a cake on another screen goes into its drafts, from the moment of the call. */
export function changeDrafts(accountId: string, cakeId: string, change: (draft: Draft) => Draft): Promise<void> {
  return place.changeWhere(accountId, idOf(cakeId, ''), change);
}

/** Newest first. Damaged ones are skipped, never deleted. */
export async function allDrafts(accountId: string): Promise<Draft[]> {
  return (await readDrafts(accountId)).drafts;
}

/** The drafts of one cake, newest first. */
export async function draftsFor(accountId: string, cakeId: string): Promise<Draft[]> {
  return (await allDrafts(accountId)).filter((draft) => draft.cake.id === cakeId);
}

/** `unreadable`: the phone didn't answer, so there may be more. */
export async function readDrafts(accountId: string): Promise<{ drafts: Draft[]; damaged: Damaged[]; unreadable: boolean }> {
  const { found, damaged, unreadable } = await place.read(accountId);
  // What she typed counts, also when the cake it started from is damaged.
  const drafts = found.map(({ base, ...draft }) => (isCake(base) ? { ...draft, base } : draft));
  return { drafts, damaged, unreadable };
}

/** She has heard that it can't be read. `id` as in `damaged`. */
export const dropDamagedDraft = place.forget;

/** For signing out: every draft of this account goes, the damaged ones too. */
export const dropAllDrafts = place.clear;

/** Whether she would lose something with it: it isn't the stored cake, or an empty new one. */
export function isUnsaved(cake: Cake, cakes: readonly Cake[], settings: Settings): boolean {
  return !sameCake(cake, cakes.find(({ id }) => id === cake.id) ?? newCake(cake.id, settings));
}

function isDraft(value: unknown): value is Draft {
  return isObject(value) && isCake(value.cake) && typeof value.changedAt === 'string' && typeof value.source === 'string';
}
