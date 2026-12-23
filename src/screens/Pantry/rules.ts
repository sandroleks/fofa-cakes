// The rules of the ingredient form, without React: what she typed on top of what is stored, and
// what can be told from it. A wrong unit or amount quietly makes every cake's price wrong, so
// nothing here guesses: without a size at the end of the name, amount and unit are hers to fill in.
import { unitCost } from '../../domain/cost';
import { parseAmount } from '../../domain/format';
import { packageIn, sameThing } from '../../domain/package';
import type { Ingredient, Unit } from '../../domain/types';

/** What she can change. Null is not filled in yet. */
export type Content = Pick<Ingredient, 'name' | 'amount' | 'note' | 'checkedOn'> & { price: number | null; unit: Unit | null };
export const KEYS = ['name', 'price', 'amount', 'unit', 'note', 'checkedOn'] as const satisfies (keyof Content)[];

/** `seen`: she has been in the package's field since. */
export interface FromName { name: string; amount: boolean; unit: boolean; seen?: boolean }

/** What a form opens with. `fromName`: from one that was closed. */
export type FormStart = Partial<Ingredient> & { fromName?: FromName | null };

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
  /** What was read from this name, and is still as it was read. It goes when the name means something else. */
  fromName: FromName | null;
  /** She typed "1.000": a thousand grams, but one kilo. Kept as she typed it, until the unit decides. */
  dotted: string;
}

type Stored = Ingredient | undefined;

export const NOTHING: Typed = { mine: {}, before: {}, wrong: {}, fromName: null, dotted: '' };

/** `start` is what the form opens with. Where it differs from what is stored, she typed it. */
export function begin(start: FormStart, stored: Stored): Typed {
  const typed = KEYS.filter((key) => start[key] !== undefined && start[key] !== stored?.[key]);
  const mine = Object.fromEntries(typed.map((key) => [key, start[key]])) as Partial<Content>;
  return withPackage({ ...NOTHING, mine, before: startOf(typed, stored), fromName: start.fromName ?? null }, stored);
}

/** Today on her phone, as YYYY-MM-DD. */
export function todayHere(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** The form as she sees it. */
export function valuesOf({ mine, before }: Typed, stored: Stored, today = todayHere()): Content {
  const merged = { name: '', price: null, amount: null, unit: null, note: '', ...pick(stored, KEYS), ...before, ...mine };
  // A new price has been checked today, unless she says otherwise.
  const priced = !stored || PRICED.some((key) => mine[key] !== undefined && mine[key] !== before[key]);
  return { ...merged, checkedOn: mine.checkedOn !== undefined ? mine.checkedOn : priced ? today : stored.checkedOn };
}

export type Errors = Partial<Record<'name' | 'price' | 'amount' | 'unit', string>>;

/** What stops it from being saved. */
export function errorsOf({ name, price, amount, unit }: Content): Errors {
  const errors: Errors = {};
  if (name.trim() === '') errors.name = 'Enter a name.';
  if (price === null || price < 0) errors.price = 'Enter what you paid.';
  if (amount === null || amount <= 0) errors.amount = 'Enter the package amount.';
  else if (unit === null) errors.unit = 'Choose a unit for the package.';
  return errors;
}

/** Every change goes through here, `typeAmount` or `chooseUnit`. */
export function change(typed: Typed, stored: Stored, fields: Partial<Content>, wrong: Typed['wrong'] = {}): Typed {
  return {
    ...typed,
    mine: { ...typed.mine, ...fields },
    before: { ...startOf(Object.keys(fields) as (keyof Content)[], stored), ...typed.before },
    wrong: { ...typed.wrong, ...wrong },
    fromName: typed.fromName && {
      ...typed.fromName, ...('amount' in fields && { amount: false }), ...('unit' in fields && { unit: false }),
    },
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

/**
 * She was adding one she turns out to have: what she paid and the package, as her changes to that
 * one. Not a package from the name that she hasn't seen.
 */
export function asChangeOf(typed: Typed, twin: Ingredient): Typed {
  const { price, amount, unit } = typed.mine;
  const hers = Object.entries({ price, ...(!isUnseen(typed) && { amount, unit }) }).filter(([, value]) => value !== null && value !== undefined);
  return inThousands({ ...begin(Object.fromEntries(hers), twin), dotted: typed.dotted }, twin);
}

/** Takes the package from the name, unless she has filled it in, and takes back what no longer fits. */
export function withPackage(typed: Typed, stored: Stored): Typed {
  const { mine, before, wrong, fromName } = typed;
  if (mine.name === undefined || mine.name === fromName?.name) return typed;
  const amount = mine.amount === undefined ? stored?.amount ?? null : mine.amount;
  const isFree = fromName ? fromName.amount && fromName.unit : amount === null && mine.unit === undefined && !wrong.amount;
  const found = isFree ? packageIn(mine.name) : null;
  if (found) {
    return {
      ...typed, mine: { ...mine, ...found }, before: { ...startOf(['amount'], stored), ...before },
      fromName: { name: mine.name, amount: true, unit: true },
    };
  }
  if (!fromName || sameThing(fromName.name, mine.name)) return typed;
  const rest = { ...mine };
  if (fromName.amount) delete rest.amount;
  if (fromName.unit) delete rest.unit;
  return { ...typed, mine: rest, fromName: null };
}

/** She is in the package's field, and sees what was read from the name. */
export const see = (typed: Typed): Typed =>
  (typed.fromName && !typed.fromName.seen ? { ...typed, fromName: { ...typed.fromName, seen: true } } : typed);

/** Whether there is a package from the name that she has only passed by. */
export const isUnseen = ({ fromName }: Typed): boolean =>
  fromName !== null && !fromName.seen && (fromName.amount || fromName.unit);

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

/** What hardly anything she bakes with costs: per kilo or litre, and per piece. */
const USUAL = { measure: [0.2, 300], piece: [0.02, 20] } as const;

export function isOddPrice({ price, amount, unit }: Pick<Content, 'price' | 'amount' | 'unit'>): boolean {
  if (price === null || unit === null) return false;
  const perBase = unitCost({ price, amount, unit });
  if (perBase === null) return false;
  const [least, most] = unit === 'piece' ? USUAL.piece : USUAL.measure;
  const shown = unit === 'piece' ? perBase : perBase * 1000;
  // Tiny differences only come from the calculation.
  return shown < least - 1e-9 || shown > most + 1e-9;
}

const PRICED = ['price', 'amount', 'unit'] as const;

function startOf(keys: readonly (keyof Content)[], stored: Stored): Partial<Content> {
  const priced = keys.some((key) => (PRICED as readonly string[]).includes(key));
  return pick(stored, priced ? [...new Set([...keys, ...PRICED])] : keys);
}

function pick(item: Stored, keys: readonly (keyof Content)[]): Partial<Content> {
  return item ? Object.fromEntries(keys.map((key) => [key, item[key]])) : {};
}
