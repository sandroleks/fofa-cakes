import type { SupabaseClient } from '@supabase/supabase-js';
import { sameCake } from '../domain/recipe';
import type { Cake, CakeType, Ingredient, Settings } from '../domain/types';
import { CakeChangedError, saveCake } from './saveCake';
import { loadWorkspace } from './workspace';

export type SaveResult =
  | { kind: 'saved'; version: number }
  /** `theirs` is null when the cake was deleted on the other device. */
  | { kind: 'changed-elsewhere'; theirs: Cake | null };

/**
 * Saves, and explains a refusal. When a save arrived but its reply got lost, a
 * retry is refused too; if what is stored is what she sent, that is a success.
 */
export async function trySave(client: SupabaseClient, cake: Cake): Promise<SaveResult> {
  try {
    return { kind: 'saved', version: await saveCake(client, cake) };
  } catch (problem) {
    if (!(problem instanceof CakeChangedError)) throw problem;
    const theirs = (await loadWorkspace(client)).cakes.find((item) => item.id === cake.id) ?? null;
    return theirs && sameCake(theirs, cake)
      ? { kind: 'saved', version: theirs.version }
      : { kind: 'changed-elsewhere', theirs };
  }
}

/**
 * Saves an ingredient. Setting deleted_at to null in the same request shows it
 * again if it was hidden elsewhere: she is still using it, so it must not vanish.
 */
export async function saveIngredient(client: SupabaseClient, item: Ingredient): Promise<void> {
  const { error } = await client.from('ingredients').upsert({
    id: item.id, name: item.name.trim(), price: item.price, amount: item.amount,
    unit: item.unit, note: item.note.trim(), checked_on: item.checkedOn, deleted_at: null,
  });
  if (error) throw error;
}

export async function saveSettings(client: SupabaseClient, settings: Settings): Promise<void> {
  const { error } = await client.from('settings').upsert({
    hourly_rate: settings.hourlyRate, box: settings.box, energy: settings.energy,
    delivery: settings.delivery, markup: settings.markup, menu_title: settings.menuTitle,
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export type Kind = 'cakes' | 'ingredients';

/** Hides the row. Nothing is ever erased. */
export function remove(client: SupabaseClient, kind: Kind, id: string): Promise<void> {
  return mark(client, kind, id, new Date().toISOString());
}

export function restore(client: SupabaseClient, kind: Kind, id: string): Promise<void> {
  return mark(client, kind, id, null);
}

async function mark(client: SupabaseClient, kind: Kind, id: string, deletedAt: string | null): Promise<void> {
  const { data, error } = await client.from(kind).update({ deleted_at: deletedAt }).eq('id', id).select('id');
  if (error) throw error;
  // A clear answer, so it carries a code: sending it again would change nothing.
  if (data.length !== 1) throw Object.assign(new Error(`No row in ${kind} was changed.`), { code: 'no_row' });
}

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
