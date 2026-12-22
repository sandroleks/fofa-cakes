// The rules of the recipe editor. Nothing here knows about the screen or about saving.
import type { Draft } from '../../data/drafts';
import type { Cake, CakeLine, CakeType, Ingredient, ShownCake, Unit } from '../../domain/types';
import { eur, numberText } from '../../domain/format';
import { sameCake } from '../../domain/recipe';
import { inPantry } from '../../domain/search';
import { compatible, toBase } from '../../domain/units';
import { cakeDrawing } from '../../drawings/choose';
import type { TakenBack } from './opening';

/**
 * Stands in a cake for a field that is empty or holds no number, where the cake needs one.
 * `checkCake` refuses it, so it can never be saved as if it were 0.
 */
export const NOT_A_NUMBER = Number.NaN;

/** For a field: nothing rather than "NaN". */
export const orEmpty = (value: number | null) => (value === null || Number.isNaN(value) ? null : value);

/** A cake being edited. `keys` tells its rows apart, one for each line and in the same order. */
export interface Recipe {
  cake: ShownCake;
  keys: readonly string[];
}

let made = 0;
const newKey = () => `row-${made += 1}`;

export const recipeOf = (cake: ShownCake): Recipe => ({ cake, keys: cake.lines.map(newKey) });

const withRows = ({ cake }: Recipe, keys: readonly string[], lines: CakeLine[]): Recipe => ({ cake: { ...cake, lines }, keys });

export function addLine(recipe: Recipe, line: CakeLine): Recipe {
  return withRows(recipe, [...recipe.keys, newKey()], [...recipe.cake.lines, line]);
}

export function setLine(recipe: Recipe, key: string, fields: Partial<CakeLine>): Recipe {
  return withRows(recipe, recipe.keys, recipe.cake.lines.map((line, index) => (
    recipe.keys[index] === key ? { ...line, ...fields } : line)));
}

export function removeLine(recipe: Recipe, key: string): Recipe {
  const others = (_: unknown, index: number) => recipe.keys[index] !== key;
  return withRows(recipe, recipe.keys.filter(others), recipe.cake.lines.filter(others));
}

/** A row she removed, and where it was. */
export interface Removed {
  key: string;
  line: CakeLine;
  /** The row before it. Null when it was the first. */
  after: string | null;
  index: number;
}

/** Undo: back behind the row it followed. */
export function putBack(recipe: Recipe, { key, line, after, index }: Removed): Recipe {
  if (recipe.keys.includes(key)) return recipe;
  const before = after === null ? -1 : recipe.keys.indexOf(after);
  const at = after === null || before >= 0 ? before + 1 : Math.min(index, recipe.keys.length);
  return withRows(recipe, recipe.keys.toSpliced(at, 0, key), recipe.cake.lines.toSpliced(at, 0, line));
}

const UNITS: readonly Unit[] = ['g', 'kg', 'ml', 'L', 'piece'];

/** The units an ingredient bought in `unit` can be used in. */
export const unitsLike = (unit: Unit): Unit[] => UNITS.filter((other) => compatible(other, unit));

/**
 * The unit a new row starts in: the one she used last for this ingredient. Otherwise what a recipe
 * is written in, since flour is bought by the kilo and weighed in grams.
 */
export function startUnit(item: Ingredient, cakes: readonly Cake[]): Unit {
  const last = cakes.flatMap(({ lines }) => lines).findLast((line) => line.ingredientId === item.id && compatible(line.unit, item.unit));
  if (last) return last.unit;
  if (item.unit === 'kg') return 'g';
  return item.unit === 'L' ? 'ml' : item.unit;
}

/** The same amount in another unit. Only the noise of the calculation is cut off, nothing is rounded. */
export function convertAmount(amount: number | null, from: Unit, to: Unit): number | null {
  if (amount === null || from === to || !compatible(from, to)) return amount;
  return Number((toBase(amount, from) / toBase(1, to)).toPrecision(15));
}

/** "Farinha 1 kg" with the number and its unit always on one line. As long as before, so parts of it can be marked. */
export const nameToShow = (name: string) => name.replace(/(\d) (?=(?:kg|g|ml|cl|l|un)(?![\p{L}\p{N}]))/giu, '$1\u00a0');

/** What the search offers before she types: what most of her cakes use, without what this one has. */
export function mostUsed(items: readonly Ingredient[], cakes: readonly Cake[], lines: readonly CakeLine[]): Ingredient[] {
  const here = new Set(lines.map(({ ingredientId }) => ingredientId));
  const uses = new Map<string | null, number>();
  for (const cake of cakes) {
    for (const id of new Set(cake.lines.map(({ ingredientId }) => ingredientId))) uses.set(id, (uses.get(id) ?? 0) + 1);
  }
  return inPantry(items).filter(({ id }) => !here.has(id))
    .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'pt'));
}

/** The type that the name of a new cake gives away. Null when it could be anything. */
export function typeFromName(name: string): CakeType | null {
  // The drawings know the words for these in all her languages.
  const drawing = cakeDrawing({ name, type: 'cake' });
  if (drawing === 'basque' || /cheesecake$/i.test(drawing)) return 'cheesecake';
  return ['tiramisu', 'pudim'].includes(drawing) || /mousse$/i.test(drawing) ? 'dessert' : null;
}

/** What this form shows. The rest of a cake is changed on other screens. */
const SHOWN = ['name', 'type', 'tinCm', 'box', 'energy', 'delivery', 'labourHours', 'markup', 'lines'] as const satisfies (keyof Cake)[];
const shownOf = (cake: Cake) => Object.fromEntries(SHOWN.map((field) => [field, cake[field]])) as Pick<Cake, (typeof SHOWN)[number]>;

/**
 * Her edit on top of the cake as it is stored now, when only what this form doesn't show has
 * changed since she began, such as the price: there is nothing to ask about then. Null when the
 * recipe has changed too, or when nobody knows what she began with.
 */
export function onStored(mine: Cake, began: Cake | undefined, stored: ShownCake): ShownCake | null {
  return began && sameCake(hersOn(began, stored), stored) ? hersOn(mine, stored) : null;
}

/** Her recipe over another device's: what this form doesn't show, such as the price, stays theirs. */
export const hersOn = (mine: Cake, theirs: ShownCake): ShownCake => ({ ...theirs, ...shownOf(mine) });

const count = ({ lines }: Cake) => `${lines.length} ingredient${lines.length === 1 ? '' : 's'}`;
/** What tells one version from another, the most telling first. */
const TELLING: ((cake: Cake) => string)[] = [
  ({ name }) => `“${name.trim()}”`,
  ({ type }) => type,
  ({ tinCm }) => (tinCm === null ? 'no tin' : `${numberText(tinCm)} cm`),
  count,
  ({ labourHours }) => `${numberText(labourHours)} h`,
  ({ markup }) => `${numberText(markup)} % markup`,
  ({ box }) => `box ${eur(box)}`,
  ({ energy }) => `energy ${eur(energy)}`,
  ({ delivery }) => `delivery ${eur(delivery)}`,
];

/** Two versions in a few words each, by what differs. For the buttons she chooses with. */
export function tellApart(mine: Cake, theirs: Cake): [mine: string, theirs: string] {
  const differ = TELLING.filter((tell) => tell(mine) !== tell(theirs)).slice(0, 2);
  if (differ.length === 0) return [count(mine), `${count(theirs)}, other amounts`];
  const say = (cake: Cake) => differ.map((tell) => tell(cake)).join(', ');
  return [say(mine), say(theirs)];
}

/** "farinha" -> "Farinha", for a new name in the pantry. */
export function capital(name: string): string {
  const [first = '', ...rest] = name;
  return first.toLocaleUpperCase() + rest.join('');
}

/** The stored cake was changed after she began this draft, by something that isn't in it. */
export function isOlder({ cake, source }: Pick<Draft, 'cake' | 'source'>, stored: Cake | undefined): boolean {
  if (!stored) return false;
  // Made on top of a change of her own that hadn't arrived yet: that one has given the cake its next version.
  const ownChange = cake.after !== undefined && cake.after !== source;
  return stored.version > cake.version + (ownChange ? 1 : 0);
}

/** Whether `now`, an unsaved version of the same cake, is newer than what she takes back. */
export const isNewer = (now: Cake, { id, cake, instead }: TakenBack): boolean =>
  now.id === id && !sameCake(now, cake) && !(instead && sameCake(now, instead));
