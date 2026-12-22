import type { Cake, CakeLine, Ingredient, Settings } from './types';
import { compatible, toBase } from './units';

export type LineProblem = 'no-ingredient' | 'unit' | 'no-price' | 'no-amount';

export interface LineCost {
  line: CakeLine;
  cost: number;
  problem: LineProblem | null;
}

export interface CakeCost {
  lines: LineCost[];
  problems: LineCost[];
  ingredients: number;
  extras: number;
  labour: number;
  total: number;
  suggestedPrice: number;
  /** Her price if she set one, otherwise the suggested price. */
  price: number;
  /** Price minus every cost, her time included. Negative means a loss. */
  keep: number;
}

export type IngredientLookup = (id: string) => Ingredient | undefined;
export type CostInput = Pick<
  Cake,
  'lines' | 'box' | 'energy' | 'delivery' | 'labourHours' | 'markup' | 'myPrice'
>;

/** Cost of one gram, millilitre or piece. Null when it can't be worked out. */
export function unitCost(item: Pick<Ingredient, 'price' | 'amount' | 'unit'>): number | null {
  if (item.amount === null || !(item.amount > 0) || !(item.price >= 0)) return null;
  return item.price / toBase(item.amount, item.unit);
}

function costLine(line: CakeLine, lookup: IngredientLookup): LineCost {
  const blocked = (problem: LineProblem): LineCost => ({ line, cost: 0, problem });

  const ingredient = line.ingredientId === null ? undefined : lookup(line.ingredientId);
  if (!ingredient) return blocked('no-ingredient');
  if (!compatible(line.unit, ingredient.unit)) return blocked('unit');
  const perBase = unitCost(ingredient);
  if (perBase === null) return blocked('no-price');
  if (line.amount === null || !(line.amount > 0)) return blocked('no-amount');
  return { line, cost: perBase * toBase(line.amount, line.unit), problem: null };
}

/** Nothing is rounded here. Round only when showing a number. */
export function costCake(
  cake: CostInput,
  lookup: IngredientLookup,
  settings: Pick<Settings, 'hourlyRate'>,
): CakeCost {
  const lines = cake.lines.map((line) => costLine(line, lookup));
  const ingredients = lines.reduce((sum, line) => sum + line.cost, 0);
  const extras = cake.box + cake.energy + cake.delivery;
  const labour = cake.labourHours * settings.hourlyRate;
  const total = ingredients + extras + labour;
  const suggestedPrice = total * (1 + cake.markup / 100);
  const price = cake.myPrice ?? suggestedPrice;

  return {
    lines,
    problems: lines.filter((line) => line.problem !== null),
    ingredients,
    extras,
    labour,
    total,
    suggestedPrice,
    price,
    keep: price - total,
  };
}
