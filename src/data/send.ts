// How a change is sent. The first try, right after she made it, is a plain write.
// One that had to wait only goes over the value she started from, so that it never
// overwrites what the other device did meanwhile. A cake always does, by its version.
import type { SupabaseClient } from '@supabase/supabase-js';
import { sameCake } from '../domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient, type Settings } from '../domain/types';
import {
  bringBack, cakeRow, ingredientFields, ingredientRow, noRow, remove, saveIngredient, saveSettings, settingsFields,
  trySave, type Result,
} from './changes';
import type { Change } from './layers';
import { toCake, toIngredient, toSettings, type SettingsRow } from './workspace';

type Of<Type extends Change['type']> = Extract<Change, { type: Type }>;

/** `late`: it had to wait. Its cake, or the one it removes, carries the version to go by. */
export async function sendChange(
  client: SupabaseClient, change: Change, late: boolean, signal: AbortSignal,
): Promise<Result> {
  switch (change.type) {
    case 'cake': return trySave(client, change.cake, signal);
    case 'restore': return bringBack(client, change, signal);
    case 'ingredient':
      if (late) return ingredientLate(client, change, signal);
      await saveIngredient(client, change.item, signal);
      break;
    case 'settings':
      if (late) return settingsLate(client, change, signal);
      await saveSettings(client, change.settings, signal);
      break;
    case 'remove':
      if (late) return removeLate(client, change, signal);
      await remove(client, change.kind, change.id, signal);
  }
  return { kind: 'saved' };
}

/** What is stored now. `stamp` changes with every write; null when there is no row. */
interface Row<T> {
  value: T | null;
  stamp: string | number | null;
}

/** `write` changes the row only while it still has this stamp, and returns what it changed. */
async function overHerStart<T extends Cake | Ingredient | Settings>(steps: {
  read(): Promise<Row<T>>;
  isHers(value: T | null): boolean;
  isStart(value: T | null): boolean;
  write(stamp: Row<T>['stamp']): PromiseLike<{ data: unknown[] | null; error: unknown }>;
}): Promise<Result> {
  for (let tries = 0; tries < 3; tries += 1) {
    const { value, stamp } = await steps.read();
    if (steps.isHers(value)) return { kind: 'saved' };
    if (!steps.isStart(value)) return { kind: 'changed-elsewhere', theirs: value };
    const { data, error } = await steps.write(stamp);
    if (error) throw error;
    if (data?.length === 1) return { kind: 'saved' };
    // Someone wrote in between: look again.
  }
  throw new Error('The row keeps changing.');
}

function ingredientLate(client: SupabaseClient, { item, from }: Of<'ingredient'>, signal: AbortSignal) {
  return overHerStart<Ingredient>({
    read: () => readIngredient(client, item.id, signal),
    isHers: (value) => sameIngredient(value, { ...item, deletedAt: null }),
    isStart: (value) => sameIngredient(value, from),
    write: (stamp) => (stamp === null
      ? client.from('ingredients').upsert(ingredientFields(item), { ignoreDuplicates: true })
      : client.from('ingredients').update(ingredientFields(item)).eq('id', item.id).eq('updated_at', stamp)
    ).select('id').abortSignal(signal),
  });
}

function settingsLate(client: SupabaseClient, { settings, from }: Of<'settings'>, signal: AbortSignal) {
  return overHerStart<Settings>({
    read: async () => {
      const { data, error } = await client.from('settings').select('*').abortSignal(signal).maybeSingle<SettingsRow>();
      if (error) throw error;
      return data ? { value: toSettings(data), stamp: data.updated_at } : { value: DEFAULT_SETTINGS, stamp: null };
    },
    isHers: (value) => sameSettings(value, settings),
    isStart: (value) => sameSettings(value, from),
    write: (stamp) => (stamp === null
      ? client.from('settings').upsert(settingsFields(settings), { onConflict: 'user_id', ignoreDuplicates: true })
      : client.from('settings').update(settingsFields(settings)).eq('updated_at', stamp)
    ).select('id').abortSignal(signal),
  });
}

function removeLate(client: SupabaseClient, { kind, id, from }: Of<'remove'>, signal: AbortSignal) {
  const hide = (column: string) => (stamp: Row<unknown>['stamp']) => client.from(kind)
    .update({ deleted_at: new Date().toISOString() }).eq('id', id).eq(column, stamp).select('id').abortSignal(signal);
  if (kind === 'ingredients') {
    return overHerStart<Ingredient>({
      read: async () => {
        const row = await readIngredient(client, id, signal);
        if (!row.value) throw noRow(kind);
        return row;
      },
      isHers: (value) => value?.deletedAt !== null,
      isStart: (value) => sameIngredient(value, from as Ingredient | null),
      write: hide('updated_at'),
    });
  }
  const start = from as Cake | null;
  // `value` is null for a cake that is already deleted.
  return overHerStart<Cake>({
    read: async () => {
      const row = await cakeRow(client, id, signal);
      if (!row) throw noRow(kind);
      return { value: row.deleted_at === null ? toCake(row) : null, stamp: row.version };
    },
    isHers: (value) => value === null,
    isStart: (value) => value !== null && start !== null
      && (value.version === start.version || sameCake(value, start)),
    write: hide('version'),
  });
}

async function readIngredient(client: SupabaseClient, id: string, signal: AbortSignal): Promise<Row<Ingredient>> {
  const row = await ingredientRow(client, id, signal);
  return row ? { value: toIngredient(row), stamp: row.updated_at } : { value: null, stamp: null };
}

/** Everything she can edit is equal, and both are deleted or neither. Null is "not there". */
function sameIngredient(a: Ingredient | null, b: Ingredient | null): boolean {
  if (!a || !b) return a === b;
  return a.name.trim() === b.name.trim() && a.price === b.price && a.amount === b.amount && a.unit === b.unit
    && a.note.trim() === b.note.trim() && a.checkedOn === b.checkedOn
    && (a.deletedAt === null) === (b.deletedAt === null);
}

function sameSettings(a: Settings | null, b: Settings | null): boolean {
  if (!a || !b) return a === b;
  return (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).every((key) => a[key] === b[key]);
}
