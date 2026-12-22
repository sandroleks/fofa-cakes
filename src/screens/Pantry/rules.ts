// The rules of the ingredient form, without React: what she typed on top of what is stored, and
// what can be told from it. A wrong unit or amount quietly makes every cake's price wrong, so
// nothing here guesses: what isn't clear stays empty, and the form asks.
import { unitCost } from '../../domain/cost';
import { parseAmount } from '../../domain/format';
import { packageIn, saysHowMuch, usualUnit } from '../../domain/package';
import { plain } from '../../domain/search';
import type { Ingredient, Unit } from '../../domain/types';
import { ingredientDrawing } from '../../drawings/choose';

/** What she can change. Null is not filled in yet. */
export type Content = Pick<Ingredient, 'name' | 'amount' | 'note' | 'checkedOn'> & { price: number | null; unit: Unit | null };
export const KEYS = ['name', 'price', 'amount', 'unit', 'note', 'checkedOn'] as const satisfies (keyof Content)[];

export interface Typed {
  /** Only the fields she has changed: the others follow what is stored, also when another device changes it. */
  mine: Partial<Content>;
  /**
   * What was stored in those fields when she began to change them. With any of price, amount and
   * unit it has all three: a price says nothing without its package, so they stay together.
   */
  before: Partial<Content>;
  /** Text that isn't a number. */
  wrong: { price?: boolean; amount?: boolean };
  /** The package comes from the name, so a better name may change it. */
  fromName: boolean;
  /** She typed "1.000": a thousand grams, but one kilo. Kept as she typed it, until the unit decides. */
  dotted: string;
}

type Stored = Ingredient | undefined;

export const NOTHING: Typed = { mine: {}, before: {}, wrong: {}, fromName: false, dotted: '' };

/** `start` is what the form opens with. Where it differs from what is stored, she typed it. */
export function begin(start: Partial<Ingredient>, stored: Stored): Typed {
  const typed = KEYS.filter((key) => start[key] !== undefined && start[key] !== stored?.[key]);
  const mine = Object.fromEntries(typed.map((key) => [key, start[key]])) as Partial<Content>;
  return withPackage({ ...NOTHING, mine, before: startOf(typed, stored) }, stored);
}

const COUNTED = new Set(['eggs', 'box', 'bakingPaper']);
const POURED = new Set(['milk', 'cream', 'oil']);
const POWDER = /(?<!\p{L})(em po|powder(ed)?|dried|dry|сух\p{L}*|порошо?к\p{L}*)(?!\p{L})/u;

/** How it is sold. */
export function kindOf(name: string): 'weight' | 'volume' | 'count' {
  const drawing = ingredientDrawing({ name });
  if (COUNTED.has(drawing)) return 'count';
  return POURED.has(drawing) && !POWDER.test(plain(name)) ? 'volume' : 'weight';
}

/** Today on her phone, as YYYY-MM-DD. */
export function todayHere(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** The form as she sees it. */
export function valuesOf({ mine, before, dotted }: Typed, stored: Stored, today = todayHere()): Content {
  const merged = { name: '', price: null, amount: null, note: '', ...pick(stored, KEYS), ...before, ...mine };
  const kind = kindOf(merged.name);
  const usual = dotted && kind !== 'count' ? null : usualUnit(kind, merged.amount);
  const unit = mine.unit ?? before.unit ?? stored?.unit ?? usual;
  // Pieces are the only usual unit that "1.000" can have.
  const amount = dotted && unit === 'piece' && merged.amount !== null ? parseAmount(dotted, 'g') : merged.amount;
  // A new price has been checked today, unless she says otherwise.
  const priced = !stored || PRICED.some((key) => mine[key] !== undefined && mine[key] !== before[key]);
  return { ...merged, amount, unit, checkedOn: mine.checkedOn !== undefined ? mine.checkedOn : priced ? today : stored.checkedOn };
}

export type Errors = Partial<Record<'name' | 'price' | 'amount' | 'unit', string>>;

/** What stops it from being saved. */
export function errorsOf({ name, price, amount, unit }: Content): Errors {
  const errors: Errors = {};
  if (name.trim() === '') errors.name = 'Enter a name.';
  if (price === null || price < 0) errors.price = 'Enter what you paid.';
  if (amount === null || amount <= 0) errors.amount = 'Enter the package amount.';
  else if (unit === null) errors.unit = 'Choose a unit.';
  return errors;
}

/** Every change goes through here, `typeAmount` or `chooseUnit`. */
export function change(typed: Typed, stored: Stored, fields: Partial<Content>, wrong: Typed['wrong'] = {}): Typed {
  return {
    ...typed,
    mine: { ...typed.mine, ...fields },
    before: { ...startOf(Object.keys(fields) as (keyof Content)[], stored), ...typed.before },
    wrong: { ...typed.wrong, ...wrong },
    fromName: typed.fromName && !('amount' in fields || 'unit' in fields),
  };
}

/** `text`: as she typed it. */
export function typeAmount(typed: Typed, stored: Stored, amount: number | null, valid: boolean, text: string): Typed {
  const dotted = valid && /^\s*[1-9]\d{0,2}\.\d{3}\s*$/.test(text) ? text : '';
  return inThousands({ ...change(typed, stored, { amount }, { amount: !valid }), dotted }, stored);
}

export function chooseUnit(typed: Typed, stored: Stored, unit: Unit): Typed {
  return inThousands(change(typed, stored, { unit }), stored);
}

function inThousands(typed: Typed, stored: Stored): Typed {
  const unit = typed.mine.unit ?? stored?.unit;
  if (!typed.dotted || !unit || unit === 'kg' || unit === 'L') return typed;
  // Pieces too: nobody buys one piece as "1.000".
  const amount = parseAmount(typed.dotted, unit === 'piece' ? 'g' : unit);
  return { ...typed, dotted: '', mine: { ...typed.mine, amount } };
}

/** Takes the package from the name, unless she has filled it in. */
export function withPackage(typed: Typed, stored: Stored): Typed {
  const { mine, before, wrong, fromName } = typed;
  if (mine.name === undefined) return typed;
  const amount = mine.amount === undefined ? stored?.amount ?? null : mine.amount;
  if (!fromName && (amount !== null || mine.unit !== undefined || wrong.amount)) return typed;
  const found = packageIn(mine.name);
  if (found) {
    return { ...typed, mine: { ...mine, ...found }, before: { ...startOf(['amount'], stored), ...before }, fromName: true };
  }
  // What it filled in may be wrong now. A name that says nothing leaves it.
  if (!fromName || !saysHowMuch(mine.name)) return typed;
  const { amount: _amount, unit: _unit, ...rest } = mine;
  return { ...typed, mine: rest, fromName: false };
}

/** Whether closing the form would lose something. The shop alone, kept from the one before, is nothing. */
export function isUnsaved({ mine, before, wrong }: Typed, stored: Stored): boolean {
  if (wrong.price || wrong.amount) return true;
  if (stored) return KEYS.some((key) => mine[key] !== undefined && mine[key] !== before[key]);
  return Boolean(mine.name?.trim()) || (mine.price ?? null) !== null || (mine.amount ?? null) !== null;
}

/**
 * What her changes started from, for `save.ingredient`: the saving layer compares it with what the
 * database has by then. Null for a new one.
 */
export function begunFrom({ before }: Typed, stored: Stored): Ingredient | null {
  return stored ? { ...stored, ...before } as Ingredient : null;
}

/** Hardly anything she bakes with costs less than 0,20 € or more than 300 € per kilo or litre. */
export function isOddPrice({ price, amount, unit }: Pick<Content, 'price' | 'amount' | 'unit'>): boolean {
  if (price === null || unit === null || unit === 'piece') return false;
  const perBase = unitCost({ price, amount, unit });
  // Cents that only come from the calculation don't count.
  return perBase !== null && (perBase * 1000 < 0.2 - 1e-9 || perBase * 1000 > 300 + 1e-9);
}

const PRICED = ['price', 'amount', 'unit'] as const;

function startOf(keys: readonly (keyof Content)[], stored: Stored): Partial<Content> {
  const priced = keys.some((key) => (PRICED as readonly string[]).includes(key));
  return pick(stored, priced ? [...new Set([...keys, ...PRICED])] : keys);
}

function pick(item: Stored, keys: readonly (keyof Content)[]): Partial<Content> {
  return item ? Object.fromEntries(keys.map((key) => [key, item[key]])) : {};
}
