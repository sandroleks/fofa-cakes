import { parseNumber } from '../domain/format';
import { DEFAULT_SETTINGS, type CakeType, type Settings, type Unit } from '../domain/types';
import { compatible, isUnit } from '../domain/units';

export interface ImportIngredient {
  legacyId: string;
  name: string;
  price: number;
  amount: number | null;
  unit: Unit;
  note: string;
  checkedOn: string | null;
}

export interface ImportLine {
  ingredientLegacyId: string | null;
  amount: number | null;
  unit: Unit;
}

export interface ImportCake {
  legacyId: string;
  name: string;
  type: CakeType;
  tinCm: number | null;
  description: string;
  weightLabel: string;
  onMenu: boolean;
  box: number;
  energy: number;
  delivery: number;
  labourHours: number;
  markup: number;
  myPrice: number | null;
  lines: ImportLine[];
}

/** Something she needs to complete by hand after the move. */
export interface ImportIssue {
  where: string;
  message: string;
}

export interface ImportData {
  settings: Settings;
  ingredients: ImportIngredient[];
  cakes: ImportCake[];
  /** Gaps it already had. */
  issues: ImportIssue[];
  /** What the file didn't say clearly, and what stands there now. */
  repairs: ImportIssue[];
}

type Raw = Record<string, unknown>;

export const isRaw = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isRaw) : []);
/** Postgres refuses U+0000 and half an emoji, so neither gets past here. */
const text = (value: unknown): string =>
  value === null || value === undefined || value === false
    ? ''
    : String(value).replaceAll('\u0000', '').toWellFormed();

const graphemes = new Intl.Segmenter();

/** At most `limit` code points, as the database counts, without splitting a character she sees. */
function cut(value: string, limit: number): string {
  let kept = '';
  let length = 0;
  for (const { segment } of graphemes.segment(value)) {
    length += [...segment].length;
    if (length > limit) break;
    kept += segment;
  }
  return kept;
}
const atLeastZero = (value: unknown, fallback: number): number =>
  Math.max(0, parseNumber(value) ?? fallback);
const aboveZero = (value: unknown): number | null => {
  const number = parseNumber(value);
  return number !== null && number > 0 ? number : null;
};

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const COSTS = { hourlyRate: 'hourly rate', box: 'box', energy: 'energy', delivery: 'delivery', labourHours: 'your hours', markup: 'markup' };

/** Which of these costs a row doesn't say, for one message. Null when it says them all. */
function unreadable(row: Raw, names: readonly (keyof typeof COSTS)[]): string | null {
  const gone = names.filter((name) => (parseNumber(row[name]) ?? -1) < 0).map((name) => COSTS[name]);
  if (gone.length === 0) return null;
  const what = listed.format(gone);
  return `${what.charAt(0).toUpperCase()}${what.slice(1)} couldn’t be read. ${gone.length === 1 ? 'It’s the usual one' : 'They are the usual ones'} now.`;
}

/** What isn't a row at all is left out, and counted. */
const leftOut = (value: unknown) => (Array.isArray(value) ? value.length - rows(value).length : 0);
const countText = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'} couldn’t be read, and ${count === 1 ? 'is' : 'are'} left out.`;

/** Old ids were unique in practice. If a file breaks that, keep both rows. */
function idMaker(prefix: string) {
  const seen = new Set<string>();
  return (value: unknown, index: number): string => {
    const base = text(value) || `${prefix}-${index + 1}`;
    let id = base;
    for (let n = 2; seen.has(id); n += 1) id = `${base}#${n}`;
    seen.add(id);
    return id;
  };
}

/**
 * Reads what the old app stored or exported. Mirrors `normalise` in
 * legacy/js/store.js, except that unusable amounts become null and are reported.
 */
export function parseLegacy(json: string): ImportData {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('This is not a Fofa backup file.');
  }
  if (!isRaw(raw) || (!Array.isArray(raw.ingredients) && !Array.isArray(raw.recipes))) {
    throw new Error('This file has no cakes or ingredients.');
  }

  const issues: ImportIssue[] = [];
  const repairs: ImportIssue[] = [];
  const repaired = (where: string, message: string | null | false) => { if (message) repairs.push({ where, message }); };
  const rawSettings = isRaw(raw.settings) ? raw.settings : {};
  const settings: Settings = {
    hourlyRate: atLeastZero(rawSettings.hourlyRate, DEFAULT_SETTINGS.hourlyRate),
    box: atLeastZero(rawSettings.box, DEFAULT_SETTINGS.box),
    energy: atLeastZero(rawSettings.energy, DEFAULT_SETTINGS.energy),
    delivery: atLeastZero(rawSettings.delivery, DEFAULT_SETTINGS.delivery),
    markup: atLeastZero(rawSettings.markup, DEFAULT_SETTINGS.markup),
    menuTitle: cut(text(rawSettings.menuTitle).trim(), 40) || DEFAULT_SETTINGS.menuTitle,
  };

  repaired('Your usual costs', unreadable(rawSettings, ['hourlyRate', 'box', 'energy', 'delivery', 'markup']));
  const title = text(rawSettings.menuTitle).trim();
  repaired('Your menu', title === '' ? `There was no title. It’s “${settings.menuTitle}” now.` : title !== settings.menuTitle && 'The title was too long, and is cut.');

  const ingredientId = idMaker('ingredient');
  const ingredients = rows(raw.ingredients).map((row, index): ImportIngredient => {
    const name = text(row.name).trim() || 'Unnamed ingredient';
    repaired(name, text(row.name).trim() === '' && 'There was no name.');
    repaired(name, !isUnit(row.unit) && 'The unit couldn’t be read. It’s g now.');
    // Costs stay as they were: an unusable price counts as 0, but it is reported.
    const price = parseNumber(row.price);
    if (price === null || price < 0) issues.push({ where: name, message: 'Enter the package price.' });
    const amount = aboveZero(row.amount);
    if (amount === null) issues.push({ where: name, message: 'Enter the package amount.' });
    const checkedText = text(row.checked);
    const checked = checkedText.slice(0, 10);
    const checkedOn = isDate(checked) ? checked : null;
    if (checkedText !== '' && checkedOn === null) {
      issues.push({ where: name, message: 'The last-checked date was not a real date.' });
    }
    return {
      legacyId: ingredientId(row.id, index),
      name,
      price: atLeastZero(row.price, 0),
      amount,
      unit: isUnit(row.unit) ? row.unit : 'g',
      note: text(row.note),
      checkedOn,
    };
  });
  repaired('Your pantry', !Array.isArray(raw.ingredients) && 'The list couldn’t be read.');
  const first = new Map<string, string>();
  rows(raw.ingredients).forEach((row, index) => {
    const { name } = ingredients[index]!;
    const id = text(row.id);
    const other = id === '' ? undefined : first.get(id);
    if (other === undefined) first.set(id, name);
    else repaired(name, `It had the same id as ${other}. Recipes with either of them use ${other} now.`);
  });
  repaired('Your pantry', leftOut(raw.ingredients) > 0 && countText(leftOut(raw.ingredients), 'ingredient'));
  const byId = new Map(ingredients.map((item) => [item.legacyId, item]));

  const cakeId = idMaker('cake');
  const cakes = rows(raw.recipes).map((row, index): ImportCake => {
    const name = text(row.name).trim() || 'Untitled cake';
    repaired(name, text(row.name).trim() === '' && 'There was no name.');
    repaired(name, row.type !== 'cheesecake' && row.type !== 'dessert' && row.type !== 'cake' && 'The type couldn’t be read. It’s a cake now.');
    repaired(name, parseNumber(row.tinCm) === null && 'There was no tin size. It’s 18 cm now.');
    repaired(name, [...text(row.description)].length > 160 && 'The description was too long, and is cut.');
    repaired(name, [...text(row.weightLabel)].length > 40 && 'The weight was too long, and is cut.');
    repaired(name, typeof row.menuVisible !== 'boolean' && 'It didn’t say whether it’s on the menu. It is now.');

    const lines = rows(row.lines).map((line): ImportLine => {
      const ingredient = byId.get(text(line.ingredientId));
      const amount = aboveZero(line.amount);
      let unit: Unit = isUnit(line.unit) ? line.unit : 'g';
      // Early versions stored every line in grams. Same repair as the old app.
      if (ingredient && (!isUnit(line.unit) || !compatible(unit, ingredient.unit))) {
        unit = ingredient.unit;
        repaired(name, `The unit of ${ingredient.name} didn’t fit. It’s ${unit} now.`);
      }
      if (!ingredient) {
        issues.push({ where: name, message: 'An ingredient is missing. Choose one.' });
      } else if (amount === null) {
        issues.push({ where: name, message: `Enter the amount of ${ingredient.name}.` });
      }
      return { ingredientLegacyId: ingredient?.legacyId ?? null, amount, unit };
    });

    repaired(name, leftOut(row.lines) > 0 && countText(leftOut(row.lines), 'ingredient'));
    repaired(name, !Array.isArray(row.lines) && 'The recipe couldn’t be read.');
    repaired(name, unreadable(row, ['box', 'energy', 'delivery', 'labourHours', 'markup']));

    const myPrice = aboveZero(row.myPrice);
    const priceTyped = row.myPrice !== null && row.myPrice !== undefined && row.myPrice !== '';
    if (priceTyped && myPrice === null) {
      issues.push({ where: name, message: 'There was no usable price, so it now uses the suggested price.' });
    }

    return {
      legacyId: cakeId(row.id, index),
      name,
      type: row.type === 'cheesecake' || row.type === 'dessert' ? row.type : 'cake',
      tinCm: aboveZero(parseNumber(row.tinCm) ?? 18),
      description: cut(text(row.description), 160),
      weightLabel: cut(text(row.weightLabel), 40),
      onMenu: row.menuVisible !== false,
      box: atLeastZero(row.box, settings.box),
      energy: atLeastZero(row.energy, settings.energy),
      delivery: atLeastZero(row.delivery, settings.delivery),
      labourHours: atLeastZero(row.labourHours, 0),
      markup: atLeastZero(row.markup, settings.markup),
      myPrice,
      lines,
    };
  });

  repaired('Your cakes', !Array.isArray(raw.recipes) && 'The list couldn’t be read.');
  repaired('Your cakes', leftOut(raw.recipes) > 0 && countText(leftOut(raw.recipes), 'cake'));

  return { settings, ingredients, cakes, issues, repairs };
}
