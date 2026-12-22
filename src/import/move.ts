import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace, type Workspace } from '../data/workspace';
import { costCake } from '../domain/cost';
import type { ImportData, ImportIssue } from './legacy';
import { expectedCosts } from './preview';

export interface MoveReport {
  cakes: number;
  ingredients: number;
  /** Cakes that are missing or cost something else after the move. Should be empty. */
  problems: string[];
  /** Gaps the old data already had. */
  issues: ImportIssue[];
}

/** Moves old data into the account, then reads it back and checks every cake. */
export async function moveToAccount(client: SupabaseClient, data: ImportData): Promise<MoveReport> {
  const { error } = await client.rpc('import_legacy', { p_data: toPayload(data) });
  if (error) throw error;
  const saved = await loadWorkspace(client);
  return {
    cakes: data.cakes.length,
    ingredients: data.ingredients.length,
    problems: findProblems(data, saved),
    issues: data.issues,
  };
}

export function findProblems(data: ImportData, saved: Workspace): string[] {
  const ingredients = new Map(saved.ingredients.map((item) => [item.id, item]));
  const cakes = new Map(saved.cakes.map((cake) => [cake.legacyId, cake]));
  const movedIngredients = new Set(saved.ingredients.map((item) => item.legacyId));
  const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

  const problems = data.ingredients
    .filter((item) => !movedIngredients.has(item.legacyId))
    .map((item) => `${item.name} is missing from the pantry.`);

  for (const expected of expectedCosts(data)) {
    const cake = cakes.get(expected.legacyId);
    if (!cake) {
      problems.push(`${expected.name} is missing.`);
      continue;
    }
    const cost = costCake(cake, (id) => ingredients.get(id), saved.settings);
    if (
      !same(cost.total, expected.cost.total) ||
      !same(cost.price, expected.cost.price) ||
      cost.lines.length !== expected.cost.lines.length
    ) {
      problems.push(`${expected.name} doesn't match the old version.`);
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
