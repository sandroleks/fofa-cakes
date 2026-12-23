import type { IngredientLookup } from './cost';
import { bareCake, type Cake, type CakeLine, type Settings, type ShownCake, type Unit } from './types';
import { compatible } from './units';
import { asNew, recipeOn } from './versions';

/** A cake that has never been saved, with her usual costs filled in. */
export function newCake(id: string, settings: Settings): Cake {
  return {
    id, legacyId: null, name: '', type: 'cake', tinCm: 18, description: '', weightLabel: '',
    onMenu: false, box: settings.box, energy: settings.energy, delivery: settings.delivery,
    labourHours: 2, markup: settings.markup, myPrice: null, version: 0, lines: [],
  };
}

/** "Lemon cake" -> "Lemon cake (copy)", then "(copy 2)" and so on. */
export function copyName(name: string, taken: readonly string[]): string {
  const base = name.replace(/\s+\(copy(?:\s+\d+)?\)$/i, '');
  let candidate = `${base} (copy)`;
  for (let n = 2; taken.includes(candidate); n += 1) candidate = `${base} (copy ${n})`;
  return candidate;
}

export function duplicateCake(cake: Cake, id: string, taken: readonly string[]): Cake {
  return { ...asNew(cake, id), name: copyName(cake.name, taken), onMenu: false };
}

/** Rounds to what a kitchen scale shows, but never rounds a real amount to nothing. */
export function roundAmount(value: number, unit: Unit): number {
  let digits = 1;
  if (unit === 'kg' || unit === 'L') digits = 3;
  else if (unit !== 'piece' && value >= 10) digits = 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor || value;
}

/** Tins scale by area: 18 cm to 22 cm needs about 1.49 times as much. */
export function tinFactor(fromCm: number, toCm: number): number {
  return (toCm * toCm) / (fromCm * fromCm);
}

export function scaleLines(lines: readonly CakeLine[], factor: number): CakeLine[] {
  return lines.map((line) => ({
    ...line,
    amount: line.amount === null ? null : roundAmount(line.amount * factor, line.unit),
  }));
}

export interface CakeErrors {
  name?: string;
  /** Shown when there are no rows at all. */
  lines?: string;
  /** Row number -> what to fix. */
  rows: Record<number, string>;
  /** Other fields the database would refuse. Only present when there is one. */
  other?: Partial<Record<keyof Cake, string>>;
}

const atLeastZero = (value: number) => Number.isFinite(value) && value >= 0;
const above0 = (value: number) => Number.isFinite(value) && value > 0;

/** What stops this cake from being saved. */
export function checkCake(cake: Cake, lookup: IngredientLookup): CakeErrors {
  const errors: CakeErrors = { rows: {} };
  if (cake.name.trim() === '') errors.name = 'Enter a cake name.';
  if (cake.lines.length === 0) errors.lines = 'Add at least one ingredient.';
  cake.lines.forEach((line, index) => {
    const ingredient = line.ingredientId === null ? undefined : lookup(line.ingredientId);
    if (!ingredient) errors.rows[index] = 'Choose an ingredient.';
    else if (!compatible(line.unit, ingredient.unit)) errors.rows[index] = `Use the same kind of unit as in the pantry (${ingredient.unit}).`;
    else if (ingredient.amount === null) errors.rows[index] = `Enter the package amount of ${ingredient.name} in the pantry.`;
    else if (line.amount === null || !(line.amount > 0)) errors.rows[index] = 'Enter an amount above 0.';
  });
  const other: NonNullable<CakeErrors['other']> = {};
  if (cake.tinCm !== null && !above0(cake.tinCm)) other.tinCm = 'Enter a tin size above 0.';
  if (cake.myPrice !== null && !above0(cake.myPrice)) other.myPrice = 'Enter a price above 0.';
  if (!atLeastZero(cake.box)) other.box = 'Enter 0 or more for the box.';
  if (!atLeastZero(cake.energy)) other.energy = 'Enter 0 or more for energy.';
  if (!atLeastZero(cake.delivery)) other.delivery = 'Enter 0 or more for delivery.';
  if (!atLeastZero(cake.labourHours)) other.labourHours = 'Enter 0 or more for the hours.';
  if (!atLeastZero(cake.markup)) other.markup = 'Enter 0 or more for the markup.';
  if ([...cake.description].length > 160) other.description = 'Keep the description to 160 characters.';
  if ([...cake.weightLabel].length > 40) other.weightLabel = 'Keep the weight to 40 characters.';
  if (Object.keys(other).length > 0) errors.other = other;
  return errors;
}

export function canSave(errors: CakeErrors): boolean {
  return !errors.name && !errors.lines && Object.keys(errors.rows).length === 0 && !errors.other;
}

/** An emptied field holds NaN, which JavaScript never counts as equal, not even to itself. */
const equal = (a: unknown, b: unknown) => a === b || (Number.isNaN(a) && Number.isNaN(b));

/** Everything she can edit is equal. Ignores the version and the old id. */
export function sameCake(a: Cake, b: Cake): boolean {
  const content = (cake: ShownCake) => {
    const { version: _version, legacyId: _legacyId, ...rest } = bareCake(cake);
    return rest;
  };
  const x = content(a);
  const y = content(b);
  return (Object.keys(x) as (keyof typeof x)[]).every((key) =>
    key === 'lines' ? sameLines(a.lines, b.lines) : equal(x[key], y[key]));
}

/** The same recipe, whatever has become of the price and the menu. */
export const sameRecipe = (a: Cake, b: Cake): boolean => sameCake(recipeOn(a, b), b);

function sameLines(a: readonly CakeLine[], b: readonly CakeLine[]): boolean {
  return a.length === b.length && a.every((line, index) => {
    const other = b[index]!;
    return line.ingredientId === other.ingredientId && equal(line.amount, other.amount) && line.unit === other.unit;
  });
}
