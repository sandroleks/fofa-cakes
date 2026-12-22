import { parseNumber } from '../domain/format';
import { DEFAULT_SETTINGS, type CakeType, type Settings, type Unit } from '../domain/types';
import { compatible, isUnit } from '../domain/units';
import { SAMPLE } from './sample';

export const LEGACY_STORAGE_KEY = 'fofa-cost-v1';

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
  issues: ImportIssue[];
}

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw =>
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

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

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
  const rawSettings = isRaw(raw.settings) ? raw.settings : {};
  const settings: Settings = {
    hourlyRate: atLeastZero(rawSettings.hourlyRate, DEFAULT_SETTINGS.hourlyRate),
    box: atLeastZero(rawSettings.box, DEFAULT_SETTINGS.box),
    energy: atLeastZero(rawSettings.energy, DEFAULT_SETTINGS.energy),
    delivery: atLeastZero(rawSettings.delivery, DEFAULT_SETTINGS.delivery),
    markup: atLeastZero(rawSettings.markup, DEFAULT_SETTINGS.markup),
    menuTitle: cut(text(rawSettings.menuTitle).trim(), 40) || DEFAULT_SETTINGS.menuTitle,
  };

  const ingredientId = idMaker('ingredient');
  const ingredients = rows(raw.ingredients).map((row, index): ImportIngredient => {
    const name = text(row.name).trim() || 'Unnamed ingredient';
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
  const byId = new Map(ingredients.map((item) => [item.legacyId, item]));

  const cakeId = idMaker('cake');
  const cakes = rows(raw.recipes).map((row, index): ImportCake => {
    const name = text(row.name).trim() || 'Untitled cake';

    const lines = rows(row.lines).map((line): ImportLine => {
      const ingredient = byId.get(text(line.ingredientId));
      const amount = aboveZero(line.amount);
      let unit: Unit = isUnit(line.unit) ? line.unit : 'g';
      // Early versions stored every line in grams. Same repair as the old app.
      if (ingredient && (!isUnit(line.unit) || !compatible(unit, ingredient.unit))) {
        unit = ingredient.unit;
      }
      if (!ingredient) {
        issues.push({ where: name, message: 'An ingredient is missing. Choose one.' });
      } else if (amount === null) {
        issues.push({ where: name, message: `Enter the amount of ${ingredient.name}.` });
      }
      return { ingredientLegacyId: ingredient?.legacyId ?? null, amount, unit };
    });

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

  return { settings, ingredients, cakes, issues };
}

/** True when the phone only holds the examples the old app started with. */
export function isUntouchedSample(data: ImportData): boolean {
  const sample = parseLegacy(JSON.stringify(SAMPLE));
  return JSON.stringify(data) === JSON.stringify(sample);
}
