import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace, type Workspace } from '../data/workspace';
import { costCake } from '../domain/cost';
import type { Cake, Ingredient, Settings } from '../domain/types';
import type { ImportCake, ImportData, ImportIngredient, ImportIssue } from './legacy';
import { expectedCosts } from './preview';

export interface MoveReport {
  /** Number of cakes in the old data, not the number added this time. */
  cakes: number;
  /** Number of ingredients in the old data, not the number added this time. */
  ingredients: number;
  /**
   * Settings, ingredients and cakes that are missing, differ in any field or cost
   * something else after the move. Should be empty.
   */
  problems: string[];
  /** Gaps the old data already had. */
  issues: ImportIssue[];
}

/** Moves old data into the account, then reads it back and checks all of it. */
export async function moveToAccount(client: SupabaseClient, data: ImportData): Promise<MoveReport> {
  await sendImport(client, data);
  const saved = await loadWorkspace(client);
  return {
    cakes: data.cakes.length,
    ingredients: data.ingredients.length,
    problems: findProblems(data, saved),
    issues: data.issues,
  };
}

/** All of it arrives, or nothing does. */
export async function sendImport(client: SupabaseClient, data: ImportData): Promise<void> {
  const { error } = await client.rpc('import_legacy', { p_data: toPayload(data) });
  if (error) throw error;
}

const SETTING_LABELS: [keyof Settings, string][] = [
  ['hourlyRate', 'Hourly rate'], ['box', 'Box'], ['energy', 'Energy'],
  ['delivery', 'Delivery'], ['markup', 'Markup'], ['menuTitle', 'Menu title'],
];

const INGREDIENT_LABELS: [keyof ImportIngredient & keyof Ingredient, string][] = [
  ['name', 'name'], ['price', 'price'], ['amount', 'package amount'],
  ['unit', 'unit'], ['note', 'note'], ['checkedOn', 'last-checked date'],
];

const CAKE_LABELS: [keyof ImportCake & keyof Cake, string][] = [
  ['name', 'name'], ['type', 'type'], ['tinCm', 'tin size'], ['description', 'description'],
  ['weightLabel', 'weight'], ['onMenu', 'menu choice'], ['box', 'box'], ['energy', 'energy'],
  ['delivery', 'delivery'], ['labourHours', 'hours'], ['markup', 'markup'], ['myPrice', 'price'],
];

/** Labels of the fields whose values differ. Compares with ===, so nothing is rounded. */
function changedLabels<A extends object, B extends object>(
  moved: A,
  saved: B,
  labels: readonly (readonly [keyof A & keyof B, string])[],
): string[] {
  return labels.filter(([key]) => (moved[key] as unknown) !== (saved[key] as unknown)).map(([, label]) => label);
}

/** Lines compare by their old ingredient id, so an ingredient's database id never matters. */
function linesDiffer(moved: ImportCake['lines'], saved: Cake['lines'], legacyOf: Map<string, string | null>): boolean {
  if (moved.length !== saved.length) return true;
  return moved.some((line, index) => {
    const other = saved[index]!;
    // An ingredient made in the app has no old id, so "none" is checked on its own.
    const sameIngredient = line.ingredientLegacyId === null
      ? other.ingredientId === null
      : other.ingredientId !== null && legacyOf.get(other.ingredientId) === line.ingredientLegacyId;
    return !sameIngredient || line.amount !== other.amount || line.unit !== other.unit;
  });
}

/** Compares everything the old data holds with what the account holds. Empty when all matches. */
export function findProblems(data: ImportData, saved: Workspace): string[] {
  const ingredients = new Map(saved.ingredients.map((item) => [item.id, item]));
  const legacyOf = new Map(saved.ingredients.map((item) => [item.id, item.legacyId]));
  const savedIngredients = new Map(saved.ingredients.map((item) => [item.legacyId, item]));
  const savedCakes = new Map(saved.cakes.map((cake) => [cake.legacyId, cake]));
  const expected = new Map(expectedCosts(data).map((item) => [item.legacyId, item]));
  const differs = (a: number, b: number) => Math.abs(a - b) >= 0.000001;

  const problems: string[] = [];

  for (const [key, label] of SETTING_LABELS) {
    if (data.settings[key] !== saved.settings[key]) {
      problems.push(`The setting “${label}” is different in your account, and the old one wasn't moved.`);
    }
  }

  for (const item of data.ingredients) {
    const current = savedIngredients.get(item.legacyId);
    if (!current) {
      problems.push(`${item.name} is missing from the pantry.`);
    } else if (current.deletedAt !== null) {
      problems.push(`${item.name} was deleted in your account.`);
    } else {
      const labels = changedLabels(item, current, INGREDIENT_LABELS);
      if (labels.length > 0) problems.push(`${item.name} in the pantry is different: ${labels.join(', ')}.`);
    }
  }

  for (const cake of data.cakes) {
    const current = savedCakes.get(cake.legacyId);
    if (!current) {
      problems.push(`${cake.name} is missing.`);
      continue;
    }
    const labels = changedLabels(cake, current, CAKE_LABELS);
    if (linesDiffer(cake.lines, current.lines, legacyOf)) labels.push('ingredients');
    if (labels.length > 0) problems.push(`${cake.name} is different: ${labels.join(', ')}.`);

    const price = expected.get(cake.legacyId)!.cost;
    const cost = costCake(current, (id) => ingredients.get(id), saved.settings);
    if (differs(cost.total, price.total) || differs(cost.price, price.price)) {
      problems.push(`${cake.name} doesn't cost the same as before.`);
    }
  }
  return problems;
}

function toPayload(data: ImportData) {
  const { settings } = data;
  return {
    settings: {
      hourly_rate: settings.hourlyRate, box: settings.box, energy: settings.energy,
      delivery: settings.delivery, markup: settings.markup, menu_title: settings.menuTitle,
    },
    ingredients: data.ingredients.map((item) => ({
      legacy_id: item.legacyId, name: item.name, price: item.price, amount: item.amount,
      unit: item.unit, note: item.note, checked_on: item.checkedOn,
    })),
    cakes: data.cakes.map((cake) => ({
      legacy_id: cake.legacyId, name: cake.name, type: cake.type, tin_cm: cake.tinCm,
      description: cake.description, weight_label: cake.weightLabel, on_menu: cake.onMenu,
      box: cake.box, energy: cake.energy, delivery: cake.delivery,
      labour_hours: cake.labourHours, markup: cake.markup, my_price: cake.myPrice,
      lines: cake.lines.map((line) => ({
        ingredient_legacy_id: line.ingredientLegacyId, amount: line.amount, unit: line.unit,
      })),
    })),
  };
}
