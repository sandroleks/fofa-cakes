import { readFileSync } from 'node:fs';
import vm from 'node:vm';

interface LegacyCost {
  ingredientCost: number;
  extrasCost: number;
  labourCost: number;
  totalCost: number;
  price: number;
  my?: { price: number };
}
interface LegacyState {
  settings: { hourlyRate: number };
  ingredients: { id: string }[];
  recipes: { id: string; name: string; myPrice: number | null }[];
}
interface LegacyApp {
  S: { normalise(raw: unknown): LegacyState };
  C: { costRecipe(recipe: unknown, lookup: (id: string) => unknown, settings: unknown): LegacyCost };
}

/** Runs the real old scripts, so parity is checked against them and not a copy. */
export function loadLegacyApp(): LegacyApp {
  const window: Record<string, unknown> = {};
  const context = vm.createContext({ window });
  for (const name of ['format', 'units', 'store', 'costing']) {
    vm.runInContext(readFileSync(`legacy/js/${name}.js`, 'utf8'), context);
    Object.assign(context, window);
  }
  return window as unknown as LegacyApp;
}

export function legacyCosts(json: string): { id: string; name: string; myPrice: number | null; cost: LegacyCost }[] {
  const { S, C } = loadLegacyApp();
  const state = S.normalise(JSON.parse(json));
  const lookup = (id: string) => state.ingredients.find((item) => item.id === id) ?? null;
  return state.recipes.map((recipe) => ({
    id: recipe.id,
    name: recipe.name,
    myPrice: recipe.myPrice,
    cost: C.costRecipe(recipe, lookup, state.settings),
  }));
}
