// Brings a copy back into an empty account, and says that everything is back only when it is: all of
// it is read again and compared with the file. What was begun is remembered on this phone until that
// is done, because the connection or the app can go away at any point.
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveSettings } from '../data/changes';
import { loadWorkspace, type Workspace } from '../data/workspace';
import type { Settings } from '../domain/types';
import { isEmptyAccount, type Copy } from './backup';
import { findProblems, sendImport, type MoveReport } from './move';

/** A restore that has been sent, or was about to be. */
export interface Begun {
  /** As she chose it. */
  copy: Copy;
  /** As it was sent: with ids of its own where hers were taken. */
  sent: Copy;
  /** Her usual costs until then. They come back while nothing of the copy has arrived. */
  before: Settings;
}

/** Where it is remembered. It never throws; a phone that refuses remembers nothing. */
export interface Memory {
  get(): Promise<Begun | null>;
  put(begun: Begun): Promise<void>;
  clear(): Promise<void>;
}

/** The account has cakes or ingredients of its own. Nothing was changed. */
export class NotEmptyError extends Error {}
/** The database said no, so nothing of it is there. */
export class RefusedError extends Error {}
/** It may have arrived: only another look can tell. */
export class NoAnswerError extends Error {}

const isAnswer = (problem: unknown) =>
  typeof problem === 'object' && problem !== null && 'code' in problem && Boolean(problem.code);
export const isSameCopy = (a: Copy, b: Copy) => JSON.stringify([a.savedAt, a.data]) === JSON.stringify([b.savedAt, b.data]);

const sameSettings = (a: Settings, b: Settings) => (Object.keys(b) as (keyof Settings)[]).every((key) => a[key] === b[key]);

/** Her usual costs from `from` to `to`, unless they are something else by now. */
async function exchange(client: SupabaseClient, from: Settings, to: Settings): Promise<void> {
  const { settings } = await loadWorkspace(client);
  if (sameSettings(settings, from) && !sameSettings(from, to)) await saveSettings(client, to);
}

/** What the account holds, compared with the file. What the copy hides again may still be there. */
function differences({ data, deleted }: Copy, now: Workspace): string[] {
  return findProblems(data, {
    ...now,
    ingredients: now.ingredients.map((item) => (item.legacyId !== null && deleted.has(item.legacyId) ? { ...item, deletedAt: null } : item)),
  });
}

/** The account holds exactly this copy, and nothing else that she can see. */
function isExactly(copy: Copy, now: Workspace): boolean {
  const own = new Set(copy.data.ingredients.map((item) => item.legacyId));
  return now.cakes.length === copy.data.cakes.length
    && now.ingredients.every((item) => item.deletedAt !== null || (item.legacyId !== null && own.has(item.legacyId)))
    && differences(copy, now).length === 0;
}

/** Something of it is there. The import comes as a whole or not at all, so it arrived. */
function hasArrived({ data }: Copy, { cakes, ingredients }: Workspace): boolean {
  const own = new Set([...data.cakes, ...data.ingredients].map((item) => item.legacyId));
  return [...cakes, ...ingredients.filter((item) => item.deletedAt === null)].some(({ legacyId }) => legacyId !== null && own.has(legacyId));
}

/**
 * Restores a copy. Call what it returns again after a NoAnswerError: it goes on from wherever it
 * got to, and adds nothing twice.
 */
export function restorer(client: SupabaseClient, copy: Copy, memory: Memory): () => Promise<MoveReport> {
  let begun: Begun | null = null;

  /** After the import: hides what she had deleted, reads all of it again, and compares. */
  const finish = async (sent: Copy, before?: Settings): Promise<MoveReport> => {
    // Put back while it looked as if nothing would arrive (`unfinished`).
    if (before) await exchange(client, before, sent.data.settings);
    await Promise.all([...sent.deleted].map(async ([id, at]) => {
      const { error } = await client.from('ingredients').update({ deleted_at: at }).eq('legacy_id', id);
      if (error) throw error;
    }));
    const now = await loadWorkspace(client);
    const own = new Set([...sent.data.cakes, ...sent.data.ingredients].map((item) => item.legacyId));
    const other = [...now.cakes, ...now.ingredients.filter((item) => item.deletedAt === null)].filter(({ legacyId }) => legacyId === null || !own.has(legacyId));
    const shown = now.ingredients.filter((item) => item.deletedAt === null && sent.deleted.has(item.legacyId ?? ''));
    await memory.clear();
    return {
      cakes: copy.data.cakes.length, ingredients: copy.data.ingredients.length, issues: copy.data.issues,
      problems: [
        ...differences(sent, now),
        ...shown.map((item) => `${item.name} is in your pantry again. You had deleted it.`),
        ...other.map((item) => `${item.name} is in your account too. It isn’t in the copy.`),
      ],
    };
  };

  const run = async (): Promise<MoveReport> => {
    const now = await loadWorkspace(client);
    if (!isEmptyAccount(now)) {
      if (begun && hasArrived(begun.sent, now)) return finish(begun.sent, begun.before);
      // Perhaps sent from another phone, or one that couldn't remember it.
      if (isExactly(copy, now)) return finish(copy);
      begun = null;
      throw new NotEmptyError();
    }

    // What a try before this one left behind isn't hers.
    const before = begun && sameSettings(now.settings, begun.sent.data.settings) ? begun.before : now.settings;
    begun = { copy, sent: apartFrom(copy, await deletedIds(client, now)), before };
    await memory.put(begun);
    const { data } = begun.sent;
    try {
      // First, because the account may have usual costs already, and the import never replaces them.
      // Then no cake is ever there with another hourly rate than its own.
      await saveSettings(client, data.settings);
      await sendImport(client, data);
    } catch (problem) {
      if (!isAnswer(problem)) throw problem;
      // Refused, so nothing of it is there. Neither are the costs, then.
      begun = null;
      await memory.clear();
      await saveSettings(client, before).catch(() => {});
      throw new RefusedError('The database refused it.', { cause: problem });
    }
    return finish(begun.sent);
  };

  return async () => {
    const remembered = await memory.get();
    if (remembered && isSameCopy(remembered.copy, copy)) begun = remembered;
    try {
      return await run();
    } catch (problem) {
      if (problem instanceof NotEmptyError || problem instanceof RefusedError || !begun) throw problem;
      throw new NoAnswerError('It may have arrived.', { cause: problem });
    }
  };
}

/**
 * What was begun and never finished. `arrived`: it is in her account, and only has to be checked;
 * otherwise nothing is there. Null when there is nothing to go on with.
 */
export async function unfinished(client: SupabaseClient, memory: Memory): Promise<{ copy: Copy; arrived: boolean } | null> {
  const begun = await memory.get();
  if (!begun) return null;
  const now = await loadWorkspace(client);
  const arrived = hasArrived(begun.sent, now);
  if (arrived) return { copy: begun.copy, arrived };
  // Nothing of it is there. Then its costs aren't hers, either.
  await exchange(client, begun.sent.data.settings, begun.before);
  if (isEmptyAccount(now)) return { copy: begun.copy, arrived };
  // It never arrived, and she has gone on without it.
  await memory.clear();
  return null;
}

/** The ids of what she deleted here. The import skips an id that is there already. */
async function deletedIds(client: SupabaseClient, { ingredients }: Workspace) {
  const { data, error } = await client.from('cakes').select('legacy_id').not('deleted_at', 'is', null)
    .returns<{ legacy_id: string | null }[]>();
  if (error) throw error;
  return {
    cakes: new Set(data.map((row) => row.legacy_id)),
    ingredients: new Set(ingredients.filter((item) => item.deletedAt !== null).map((item) => item.legacyId)),
  };
}

/** The copy with ids of its own, where hers are taken by something deleted. */
function apartFrom(copy: Copy, taken: { cakes: Set<string | null>; ingredients: Set<string | null> }): Copy {
  const { data } = copy;
  const renamer = (ids: string[], others: Set<string | null>) => {
    if (!ids.some((id) => others.has(id))) return (id: string) => id;
    let n = 2;
    while (ids.some((id) => others.has(`${id}~${n}`) || ids.includes(`${id}~${n}`))) n += 1;
    return (id: string) => `${id}~${n}`;
  };
  const ingredient = renamer(data.ingredients.map((item) => item.legacyId), taken.ingredients);
  const cake = renamer(data.cakes.map((item) => item.legacyId), taken.cakes);
  return {
    ...copy,
    deleted: new Map([...copy.deleted].map(([id, at]) => [ingredient(id), at])),
    data: {
      ...data,
      ingredients: data.ingredients.map((item) => ({ ...item, legacyId: ingredient(item.legacyId) })),
      cakes: data.cakes.map((item) => ({
        ...item, legacyId: cake(item.legacyId),
        lines: item.lines.map((line) => ({
          ...line, ingredientLegacyId: line.ingredientLegacyId === null ? null : ingredient(line.ingredientLegacyId),
        })),
      })),
    },
  };
}
