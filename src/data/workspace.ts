import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, type Cake, type CakeType, type Ingredient, type Settings, type ShownCake, type Unit } from '../domain/types';

export interface Workspace {
  settings: Settings;
  /** Includes deleted ingredients, because cakes may still use them. */
  ingredients: Ingredient[];
  /** One with a waiting change on top also carries `after`: see ShownCake. */
  cakes: ShownCake[];
}

export interface SettingsRow {
  updated_at: string; hourly_rate: number; box: number; energy: number; delivery: number; markup: number; menu_title: string;
}
export interface IngredientRow {
  updated_at: string; id: string; legacy_id: string | null; name: string; price: number; amount: number | null;
  unit: Unit; note: string; checked_on: string | null; deleted_at: string | null;
}
export interface CakeRow {
  id: string; legacy_id: string | null; name: string; type: CakeType; tin_cm: number | null;
  description: string; weight_label: string; on_menu: boolean; box: number; energy: number;
  delivery: number; labour_hours: number; markup: number; my_price: number | null; version: number;
  deleted_at: string | null;
  cake_ingredients: { ingredient_id: string | null; amount: number | null; unit: Unit; position: number }[];
}

/** A cake with its recipe. */
export const CAKE = '*, cake_ingredients(ingredient_id, amount, unit, position)';

export async function isMember(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc('is_member');
  if (error) throw error;
  return data === true;
}

export async function loadWorkspace(client: SupabaseClient): Promise<Workspace> {
  const [settings, ingredients, cakes] = await Promise.all([
    client.from('settings').select('*').maybeSingle<SettingsRow>(),
    client.from('ingredients').select('*').order('name').returns<IngredientRow[]>(),
    client.from('cakes').select(CAKE)
      .is('deleted_at', null).order('position').order('created_at').returns<CakeRow[]>(),
  ]);
  const error = settings.error ?? ingredients.error ?? cakes.error;
  if (error) throw error;

  return {
    settings: settings.data ? toSettings(settings.data) : DEFAULT_SETTINGS,
    ingredients: (ingredients.data ?? []).map(toIngredient),
    cakes: (cakes.data ?? []).map(toCake),
  };
}

export function toSettings(row: SettingsRow): Settings {
  return {
    hourlyRate: row.hourly_rate, box: row.box, energy: row.energy,
    delivery: row.delivery, markup: row.markup, menuTitle: row.menu_title,
  };
}

export function toIngredient(row: IngredientRow): Ingredient {
  return {
    id: row.id, legacyId: row.legacy_id, name: row.name, price: row.price, amount: row.amount,
    unit: row.unit, note: row.note, checkedOn: row.checked_on, deletedAt: row.deleted_at,
  };
}

export function toCake(row: CakeRow): Cake {
  return {
    id: row.id, legacyId: row.legacy_id, name: row.name, type: row.type, tinCm: row.tin_cm,
    description: row.description, weightLabel: row.weight_label, onMenu: row.on_menu,
    box: row.box, energy: row.energy, delivery: row.delivery, labourHours: row.labour_hours,
    markup: row.markup, myPrice: row.my_price, version: row.version,
    lines: [...row.cake_ingredients]
      .sort((a, b) => a.position - b.position)
      .map((line) => ({ ingredientId: line.ingredient_id, amount: line.amount, unit: line.unit })),
  };
}
