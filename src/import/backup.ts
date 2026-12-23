// Her own copy of everything, as a file, and reading it again. Fofa says that a copy is good, or that
// everything is back, only when it knows: so its own files are never repaired. One that isn't exactly
// as Fofa wrote it is refused. (restore.ts brings a copy back into an empty account.)
import type { Workspace } from '../data/workspace';
import type { CakeType, Unit } from '../domain/types';
import { isUnit } from '../domain/units';
import {
  isDate, isRaw, parseLegacy, type ImportCake, type ImportData, type ImportIngredient, type ImportIssue,
} from './legacy';
import { findProblems } from './move';

const VERSION = 2;

/** Her cakes, and the ingredients that count: a deleted one only while a cake still uses it. */
function whatCounts(workspace: Workspace): Workspace {
  const used = new Set(workspace.cakes.flatMap((cake) => cake.lines.map((line) => line.ingredientId)));
  return { ...workspace, ingredients: workspace.ingredients.filter((item) => item.deletedAt === null || used.has(item.id)) };
}

/**
 * Its id in the file, for each id. An older id stays, so that a copy of a copy is still the same.
 * No two are alike: a recipe would get the wrong ingredient.
 */
function idsFor(items: readonly { id: string; legacyId: string | null }[]): Map<string, string> {
  const taken = new Set<string>();
  return new Map(items.map(({ id, legacyId }) => {
    const base = legacyId ?? id;
    let own = base;
    for (let n = 2; taken.has(own); n += 1) own = `${base}#${n}`;
    taken.add(own);
    return [id, own];
  }));
}

/** Over everything else in the file, however it is laid out. It notices damage and changes by hand. */
async function checksumOf(content: object): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(content)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The text of the file. A deleted ingredient is kept while a cake uses it, because the price of that
 * cake depends on it. `mayMiss`: the newest data couldn't be loaded first.
 */
export async function toBackup(all: Workspace, exportedAt: string, mayMiss = false): Promise<string> {
  const { settings, ingredients, cakes } = whatCounts(all);
  const ingredientIds = idsFor(ingredients);
  const cakeIds = idsFor(cakes);
  const { hourlyRate, box, energy, delivery, markup, menuTitle } = settings;
  const content = {
    app: 'Fofa', version: VERSION, exportedAt, ...(mayMiss && { mayMiss }),
    settings: { hourlyRate, box, energy, delivery, markup, menuTitle },
    ingredients: ingredients.map((item) => ({
      id: ingredientIds.get(item.id), name: item.name, price: item.price, amount: item.amount,
      unit: item.unit, note: item.note, checked: item.checkedOn ?? '',
      ...(item.deletedAt !== null && { deletedAt: item.deletedAt }),
    })),
    recipes: cakes.map((cake) => ({
      id: cakeIds.get(cake.id), name: cake.name, type: cake.type, tinCm: cake.tinCm,
      description: cake.description, weightLabel: cake.weightLabel, menuVisible: cake.onMenu,
      box: cake.box, energy: cake.energy, delivery: cake.delivery,
      labourHours: cake.labourHours, markup: cake.markup, myPrice: cake.myPrice,
      lines: cake.lines.map((line) => ({
        ingredientId: line.ingredientId === null ? null : ingredientIds.get(line.ingredientId) ?? null,
        amount: line.amount, unit: line.unit,
      })),
    })),
  };
  return JSON.stringify({ ...content, checksum: await checksumOf(content) }, null, 2);
}

/** The copy, read back as it would be later, and compared with what she has. `problems` should be empty. */
export async function copyOf(workspace: Workspace, exportedAt: string, mayMiss = false): Promise<{ text: string; problems: string[] }> {
  const text = await toBackup(workspace, exportedAt, mayMiss);
  const { settings, ingredients, cakes } = whatCounts(workspace);
  const ingredientIds = idsFor(ingredients);
  const cakeIds = idsFor(cakes);
  try {
    const { data } = await readCopy(text);
    // As the account would be after restoring it.
    return { text, problems: findProblems(data, {
      settings,
      ingredients: ingredients.map((item) => ({ ...item, legacyId: ingredientIds.get(item.id)!, deletedAt: null })),
      cakes: cakes.map((cake) => ({ ...cake, legacyId: cakeIds.get(cake.id)! })),
    }) };
  } catch (error) {
    return { text, problems: [error instanceof Error ? error.message : String(error)] };
  }
}

export interface Copy {
  data: ImportData;
  /** When it was made. Null when the file doesn't say, as the old app's. */
  savedAt: string | null;
  /** The newest data couldn't be loaded first, so changes from another device may be missing. */
  mayMiss: boolean;
  /** From Fofa itself, so everything in it is just as it was. Not from the old app. */
  own: boolean;
  /** Ingredients she had deleted, that a cake still uses: id in the file -> when. */
  deleted: ReadonlyMap<string, string>;
}

/** Why a file can't be restored. The message is for her. */
export class CopyError extends Error {}
const NOT_A_COPY = 'This file isn’t a copy from Fofa. Choose the Fofa copy you saved.';
const DAMAGED = 'This copy is damaged, so nothing was restored.';
const NEWER = 'This copy is from a newer Fofa. Update Fofa first.';

/** Reads a copy, or a backup of the old app. Throws a CopyError for anything else. */
export async function readCopy(file: string): Promise<Copy> {
  const text = file.replace(/^\uFEFF/, '');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // Cut off, for example.
    throw new CopyError(/^\s*\{\s*"app"\s*:\s*"Fofa"/.test(text) ? DAMAGED : NOT_A_COPY);
  }
  if (!isRaw(raw)) throw new CopyError(NOT_A_COPY);
  if (raw.app === 'Fofa' && typeof raw.version === 'number' && raw.version > VERSION) throw new CopyError(NEWER);
  // One of its marks is enough: without the others it isn't whole.
  if (raw.app === 'Fofa' || 'checksum' in raw) return readOwn(raw);

  if (raw.app !== undefined && raw.app !== 'Fofa Cost') throw new CopyError(NOT_A_COPY);
  let data: ImportData;
  try {
    data = parseLegacy(text);
  } catch {
    throw new CopyError(NOT_A_COPY);
  }
  if (data.cakes.length === 0 && data.ingredients.length === 0) throw new CopyError(NOT_A_COPY);
  return { data, savedAt: isTime(raw.exportedAt) ? raw.exportedAt : null, mayMiss: false, own: false, deleted: new Map() };
}

const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
/** Every field that `toBackup` writes. A new one needs a higher VERSION, too. */
const KNOWN = {
  file: ['app', 'version', 'exportedAt', 'mayMiss', 'settings', 'ingredients', 'recipes', 'checksum'],
  settings: ['hourlyRate', 'box', 'energy', 'delivery', 'markup', 'menuTitle'],
  ingredient: ['id', 'name', 'price', 'amount', 'unit', 'note', 'checked', 'deletedAt'],
  recipe: [
    'id', 'name', 'type', 'tinCm', 'description', 'weightLabel', 'menuVisible',
    'box', 'energy', 'delivery', 'labourHours', 'markup', 'myPrice', 'lines',
  ],
  line: ['ingredientId', 'amount', 'unit'],
};
const TYPES: readonly CakeType[] = ['cheesecake', 'cake', 'dessert'];

/** Everything must be there, and be what Fofa writes and the database takes. Nothing is filled in. */
async function readOwn(raw: Record<string, unknown>): Promise<Copy> {
  const damaged = () => new CopyError(DAMAGED);
  const must = <T>(value: unknown, isRight: (value: unknown) => value is T): T => {
    if (!isRight(value)) throw damaged();
    return value;
  };
  /** With nothing in it that this Fofa doesn't know: she would lose that without a word. */
  const row = (value: unknown, known: readonly string[]) => {
    const it = must(value, isRaw);
    if (Object.keys(it).some((key) => !known.includes(key))) throw damaged();
    return it;
  };
  const rows = (value: unknown, known: readonly string[]) => must(value, Array.isArray).map((it) => row(it, known));
  const cost = (value: unknown) => must(value, (it): it is number => typeof it === 'number' && Number.isFinite(it) && it >= 0);
  const size = (value: unknown) => must(value, (it): it is number | null => it === null || (typeof it === 'number' && Number.isFinite(it) && it > 0));
  const text = (value: unknown, most = Infinity) => must(value, (it): it is string => typeof it === 'string' && [...it].length <= most);
  const name = (value: unknown, most?: number) => {
    if (text(value, most).trim() === '') throw damaged();
    return value as string;
  };
  const unit = (value: unknown): Unit => must(value, isUnit);
  const unique = <T extends { legacyId: string }>(items: T[]): T[] => {
    if (new Set(items.map(({ legacyId }) => legacyId)).size !== items.length) throw damaged();
    return items;
  };

  const { checksum, ...content } = raw;
  if (raw.app !== 'Fofa' || raw.version !== VERSION || checksum !== await checksumOf(content)) throw damaged();

  row(raw, KNOWN.file);

  const issues: ImportIssue[] = [];
  const costs = row(raw.settings, KNOWN.settings);
  const settings = {
    hourlyRate: cost(costs.hourlyRate), box: cost(costs.box), energy: cost(costs.energy),
    delivery: cost(costs.delivery), markup: cost(costs.markup), menuTitle: name(costs.menuTitle, 40),
  };

  const deleted = new Map<string, string>();
  const ingredients = unique(rows(raw.ingredients, KNOWN.ingredient).map((item): ImportIngredient => {
    const checked = text(item.checked);
    if (checked !== '' && !isDate(checked)) throw damaged();
    if (item.deletedAt !== undefined) deleted.set(name(item.id), must(item.deletedAt, isTime));
    const read = {
      legacyId: name(item.id), name: name(item.name), price: cost(item.price), amount: size(item.amount),
      unit: unit(item.unit), note: text(item.note), checkedOn: checked || null,
    };
    if (read.amount === null) issues.push({ where: read.name, message: 'Enter the package amount.' });
    return read;
  }));

  const byId = new Map(ingredients.map((item) => [item.legacyId, item]));
  const cakes = unique(rows(raw.recipes, KNOWN.recipe).map((item): ImportCake => {
    const own = name(item.name);
    return {
      legacyId: name(item.id), name: own, type: must(item.type, (it): it is CakeType => TYPES.includes(it as CakeType)),
      tinCm: size(item.tinCm), description: text(item.description, 160), weightLabel: text(item.weightLabel, 40),
      onMenu: must(item.menuVisible, (it): it is boolean => typeof it === 'boolean'),
      box: cost(item.box), energy: cost(item.energy), delivery: cost(item.delivery),
      labourHours: cost(item.labourHours), markup: cost(item.markup), myPrice: size(item.myPrice),
      lines: rows(item.lines, KNOWN.line).map((line) => {
        const id = line.ingredientId === null ? null : name(line.ingredientId);
        const ingredient = id === null ? undefined : byId.get(id);
        if (id !== null && !ingredient) throw damaged();
        const read = { ingredientLegacyId: id, amount: size(line.amount), unit: unit(line.unit) };
        if (!ingredient) issues.push({ where: own, message: 'An ingredient is missing. Choose one.' });
        else if (read.amount === null) issues.push({ where: own, message: `Enter the amount of ${ingredient.name}.` });
        return read;
      }),
    };
  }));

  return {
    data: { settings, ingredients, cakes, issues, repairs: [] },
    savedAt: must(raw.exportedAt, isTime), mayMiss: raw.mayMiss === undefined ? false : must(raw.mayMiss, (it): it is true => it === true), own: true, deleted,
  };
}

/** Whether a copy can be restored: nothing of hers may be doubled or overwritten. */
export const isEmptyAccount = ({ cakes, ingredients }: Workspace) =>
  cakes.length === 0 && ingredients.every((item) => item.deletedAt !== null);
