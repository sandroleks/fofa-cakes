// Her own copy of everything, as a file, and the way back from it into an empty account.
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveSettings } from '../data/changes';
import { loadWorkspace, type Workspace } from '../data/workspace';
import { parseLegacy, type ImportData } from './legacy';
import { findProblems, moveToAccount, type MoveReport } from './move';

/** Her cakes, and the ingredients that count: a deleted one only while a cake still uses it. */
function whatCounts(workspace: Workspace): Workspace {
  const used = new Set(workspace.cakes.flatMap((cake) => cake.lines.map((line) => line.ingredientId)));
  return { ...workspace, ingredients: workspace.ingredients.filter((item) => item.deletedAt === null || used.has(item.id)) };
}

/**
 * Its id in the file, for each id. An older id stays, so that a copy of a copy is still the same.
 * No two are alike: a recipe would get the wrong ingredient.
 */
function idsFor(items: readonly { id: string; legacyId: string | null }[]): Map<string, string> {
  const taken = new Set<string>();
  return new Map(items.map(({ id, legacyId }) => {
    const base = legacyId ?? id;
    let own = base;
    for (let n = 2; taken.has(own); n += 1) own = `${base}#${n}`;
    taken.add(own);
    return [id, own];
  }));
}

/**
 * In the old app's format, so that `parseLegacy` can read it back. A deleted ingredient is kept
 * while a cake uses it, because the price of that cake depends on it.
 */
export function toBackup(all: Workspace, exportedAt: string): string {
  const { settings, ingredients, cakes } = whatCounts(all);
  const ingredientIds = idsFor(ingredients);
  const cakeIds = idsFor(cakes);
  return JSON.stringify({
    app: 'Fofa', version: 2, exportedAt, settings,
    ingredients: ingredients.map((item) => ({
      id: ingredientIds.get(item.id), name: item.name, price: item.price, amount: item.amount,
      unit: item.unit, note: item.note, checked: item.checkedOn ?? '',
      ...(item.deletedAt !== null && { deletedAt: item.deletedAt }),
    })),
    recipes: cakes.map((cake) => ({
      id: cakeIds.get(cake.id), name: cake.name, type: cake.type,
      tinCm: cake.tinCm ?? 0, // the reader treats a missing size as 18 cm
      description: cake.description, weightLabel: cake.weightLabel, menuVisible: cake.onMenu,
      box: cake.box, energy: cake.energy, delivery: cake.delivery,
      labourHours: cake.labourHours, markup: cake.markup, myPrice: cake.myPrice,
      lines: cake.lines.map((line) => ({
        ingredientId: line.ingredientId === null ? '' : ingredientIds.get(line.ingredientId) ?? '',
        amount: line.amount, unit: line.unit,
      })),
    })),
  }, null, 2);
}

/** The copy, read back and compared with what she has. `problems` should be empty. */
export function copyOf(workspace: Workspace, exportedAt: string): { text: string; problems: string[] } {
  const text = toBackup(workspace, exportedAt);
  // As the account would be after restoring it.
  const { settings, ingredients, cakes } = whatCounts(workspace);
  const ingredientIds = idsFor(ingredients);
  const cakeIds = idsFor(cakes);
  const expected: Workspace = {
    settings: { ...settings, menuTitle: settings.menuTitle.trim() },
    ingredients: ingredients.map((item) => ({ ...item, name: item.name.trim(), legacyId: ingredientIds.get(item.id)!, deletedAt: null })),
    cakes: cakes.map((cake) => ({ ...cake, name: cake.name.trim(), legacyId: cakeIds.get(cake.id)! })),
  };
  const { data } = readCopy(text);
  const complete = data.ingredients.length === ingredients.length && data.cakes.length === cakes.length;
  return { text, problems: [...(complete ? [] : ['Something is missing.']), ...findProblems(data, expected)] };
}

export interface Copy {
  data: ImportData;
  /** When it was made. Null when the file doesn't say. */
  savedAt: string | null;
  /** Ingredients she had deleted, that a cake still uses: id in the file -> when. */
  deleted: ReadonlyMap<string, string>;
}

/** Reads a copy, or a backup of the old app. Throws when it is anything else, or empty. */
export function readCopy(text: string): Copy {
  const data = parseLegacy(text);
  if (data.cakes.length === 0 && data.ingredients.length === 0) throw new Error('This file has no cakes or ingredients.');
  const raw = JSON.parse(text) as { app?: unknown; exportedAt?: unknown; ingredients?: unknown };
  const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
  // The old app knew nothing of deleted ingredients.
  const rows = raw.app === 'Fofa' && Array.isArray(raw.ingredients) ? raw.ingredients as { id?: unknown; deletedAt?: unknown }[] : [];
  return {
    data,
    savedAt: isTime(raw.exportedAt) ? raw.exportedAt : null,
    deleted: new Map(rows.flatMap((row) => (row && isTime(row.deletedAt) ? [[String(row.id), row.deletedAt] as const] : []))),
  };
}

/** Whether a copy can be restored: nothing of hers may be doubled or overwritten. */
export const isEmptyAccount = ({ cakes, ingredients }: Workspace) =>
  cakes.length === 0 && ingredients.every((item) => item.deletedAt !== null);

/** The account isn't empty any more: she has added something on another device. */
export class NotEmptyError extends Error {}

/**
 * Restores a copy, reads everything back and compares it. Call what it returns again when an answer
 * got lost: nothing is added twice.
 */
export function restorer(client: SupabaseClient, copy: Copy): () => Promise<MoveReport> {
  let ready: Copy | undefined;
  let report: MoveReport | undefined;
  return async () => {
    if (!ready) {
      const now = await loadWorkspace(client);
      if (!isEmptyAccount(now)) throw new NotEmptyError();
      ready = apartFrom(copy, await deletedIds(client, now));
    }
    if (!report) {
      // First, because the account may have usual costs already, and the import never replaces them.
      // Then no cake is ever there with another hourly rate than its own.
      await saveSettings(client, ready.data.settings);
      report = await moveToAccount(client, ready.data);
    }
    // What she had deleted doesn't come back to her pantry. The recipes keep it.
    await Promise.all([...ready.deleted].map(async ([id, at]) => {
      const { error } = await client.from('ingredients').update({ deleted_at: at }).eq('legacy_id', id);
      if (error) throw error;
    }));
    return report;
  };
}

/** The ids of what she deleted here. The import skips an id that is there already, deleted or not. */
async function deletedIds(client: SupabaseClient, { ingredients }: Workspace) {
  const { data, error } = await client.from('cakes').select('legacy_id').returns<{ legacy_id: string | null }[]>();
  if (error) throw error;
  return { cakes: new Set(data.map((row) => row.legacy_id)), ingredients: new Set(ingredients.map((item) => item.legacyId)) };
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
