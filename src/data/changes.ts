// The database calls behind her changes. `sendChange` in send.ts chooses between them.
import type { SupabaseClient } from '@supabase/supabase-js';
import { sameCake } from '../domain/recipe';
import type { Cake, CakeType, Ingredient, Settings } from '../domain/types';
import type { Change, Kind } from './layers';
import { CakeChangedError, saveCake } from './saveCake';
import { CAKE, toCake, type CakeRow, type IngredientRow } from './workspace';

export type SaveResult =
  | { kind: 'saved'; version: number }
  /** `theirs` is null when the cake was deleted on the other device. */
  | { kind: 'changed-elsewhere'; theirs: Cake | null };

/** The database's answer to a change. */
export type Result =
  /** `version` is for later changes to the same cake; `cake` is one that was brought back. */
  | { kind: 'saved'; version?: number; cake?: Cake }
  | { kind: 'changed-elsewhere'; theirs: Cake | Ingredient | Settings | null };

/** For calls that need no time limit. */
const NEVER = new AbortController().signal;

/** A clear answer, so it carries a code: sending it again would change nothing. */
export const noRow = (kind: Kind) => Object.assign(new Error(`No row in ${kind} was changed.`), { code: 'no_row' });

/**
 * Saves, and explains a refusal. When a save arrived but its reply got lost, a
 * retry is refused too; if what is stored is what she sent, that is a success.
 */
export async function trySave(client: SupabaseClient, cake: Cake, signal = NEVER): Promise<SaveResult> {
  try {
    return { kind: 'saved', version: await saveCake(client, cake, signal) };
  } catch (problem) {
    if (!(problem instanceof CakeChangedError)) throw problem;
    const row = await cakeRow(client, cake.id, signal);
    const theirs = row && row.deleted_at === null ? toCake(row) : null;
    return theirs && sameCake(theirs, cake)
      ? { kind: 'saved', version: theirs.version }
      : { kind: 'changed-elsewhere', theirs };
  }
}

/**
 * Saves an ingredient. Setting deleted_at to null in the same request shows it
 * again if it was hidden elsewhere: she is still using it, so it must not vanish.
 */
export async function saveIngredient(client: SupabaseClient, item: Ingredient, signal = NEVER): Promise<void> {
  const { error } = await client.from('ingredients').upsert(ingredientFields(item)).abortSignal(signal);
  if (error) throw error;
}

export async function saveSettings(client: SupabaseClient, settings: Settings, signal = NEVER): Promise<void> {
  const { error } = await client.from('settings')
    .upsert(settingsFields(settings), { onConflict: 'user_id' }).abortSignal(signal);
  if (error) throw error;
}

/** Hides the row. Nothing is ever erased. */
export async function remove(client: SupabaseClient, kind: Kind, id: string, signal = NEVER): Promise<void> {
  const { data, error } = await client.from(kind).update({ deleted_at: new Date().toISOString() })
    .eq('id', id).select('id').abortSignal(signal);
  if (error) throw error;
  if (data.length !== 1) throw noRow(kind);
}

/** Shows a deleted row again. */
export async function restore(client: SupabaseClient, kind: Kind, id: string, signal = NEVER): Promise<void> {
  await bringBack(client, { type: 'restore', kind, id }, signal);
}

/** Only a row that is still deleted changes, so this never undoes anyone's work. */
export async function bringBack(
  client: SupabaseClient, change: Extract<Change, { type: 'restore' }>, signal: AbortSignal,
): Promise<Result> {
  const { kind, id } = change;
  const { data, error } = await client.from(kind).update({ deleted_at: null })
    .eq('id', id).not('deleted_at', 'is', null)
    .select(kind === 'cakes' ? CAKE : '*').abortSignal(signal).returns<CakeRow[]>();
  if (error) throw error;
  const row = data[0] ?? await (kind === 'cakes' ? cakeRow : ingredientRow)(client, id, signal);
  if (!row) throw noRow(kind);
  if (kind === 'ingredients') return { kind: 'saved' };
  const cake = toCake(row as CakeRow);
  // Later edits may build on its new version only if it is the cake she deleted,
  // not one the other phone has changed since.
  const hers = (change.over && data.length === 1) || (change.cake && sameCake(cake, change.cake));
  return { kind: 'saved', version: hers ? cake.version : undefined, cake };
}

export async function cakeRow(client: SupabaseClient, id: string, signal: AbortSignal): Promise<CakeRow | null> {
  const { data, error } = await client.from('cakes').select(CAKE).eq('id', id)
    .abortSignal(signal).maybeSingle<CakeRow>();
  if (error) throw error;
  return data;
}

export async function ingredientRow(client: SupabaseClient, id: string, signal: AbortSignal): Promise<IngredientRow | null> {
  const { data, error } = await client.from('ingredients').select('*').eq('id', id)
    .abortSignal(signal).maybeSingle<IngredientRow>();
  if (error) throw error;
  return data;
}

export const ingredientFields = (item: Ingredient) => ({
  id: item.id, name: item.name.trim(), price: item.price, amount: item.amount,
  unit: item.unit, note: item.note.trim(), checked_on: item.checkedOn, deleted_at: null,
});

export const settingsFields = (settings: Settings) => ({
  hourly_rate: settings.hourlyRate, box: settings.box, energy: settings.energy,
  delivery: settings.delivery, markup: settings.markup, menu_title: settings.menuTitle,
});

export interface DeletedCake {
  id: string;
  name: string;
  type: CakeType;
  deletedAt: string;
}

/** Cakes deleted in the last 30 days, newest first. Deleted ingredients are in the workspace. */
export async function deletedCakes(client: SupabaseClient, now = new Date()): Promise<DeletedCake[]> {
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client.from('cakes').select('id, name, type, deleted_at')
    .gte('deleted_at', since).order('deleted_at', { ascending: false })
    .returns<{ id: string; name: string; type: CakeType; deleted_at: string }[]>();
  if (error) throw error;
  return data.map((row) => ({ id: row.id, name: row.name, type: row.type, deletedAt: row.deleted_at }));
}
