import { describe, expect, it } from 'vitest';
import type { Workspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { copyOf, readCopy, toBackup } from '../../src/import/backup';
import { parseLegacy } from '../../src/import/legacy';
import { expectedCosts } from '../../src/import/preview';
import { SAMPLE } from '../../src/import/sample';
import { messyJson, sampleJson } from '../helpers/fixtures';

const base = { legacyId: null, note: '', checkedOn: null, deletedAt: null };
const costs = { box: 1.5, energy: 0.8, delivery: 0, labourHours: 2.5, markup: 60 };
const workspace: Workspace = {
  settings: { hourlyRate: 12, box: 1.5, energy: 0.8, delivery: 0, markup: 60, menuTitle: 'Menu' },
  ingredients: [
    { ...base, id: 'new-1', name: 'Flour', price: 0.89, amount: 1, unit: 'kg', checkedOn: '2026-07-18' },
    { ...base, id: 'new-2', legacyId: 'i-eggs', name: 'Eggs', price: 2.39, amount: 12, unit: 'piece' },
    { ...base, id: 'used', name: 'Old butter', price: 2.49, amount: 250, unit: 'g', deletedAt: '2026-12-01T00:00:00Z' },
    { ...base, id: 'unused', name: 'Gone', price: 1, amount: 1, unit: 'g', deletedAt: '2026-12-01T00:00:00Z' },
  ],
  cakes: [{
    ...costs, id: 'cake-1', legacyId: null, name: 'Lemon cake', type: 'dessert', tinCm: null, description: 'Fresh 🍋',
    weightLabel: '1,2 kg', onMenu: false, myPrice: 48, version: 4, lines: [
      { ingredientId: 'new-1', amount: 149.38271604938272, unit: 'g' },
      { ingredientId: 'new-2', amount: 3, unit: 'piece' }, { ingredientId: 'used', amount: 100, unit: 'g' },
    ],
  }],
};
const cake = workspace.cakes[0]!;
const AT = '2026-12-22T09:30:00.000Z';

describe('a copy', () => {
  it('reads back with nothing lost and the same price', async () => {
    const { data, savedAt, deleted } = await readCopy(await toBackup(workspace, AT));
    expect(savedAt).toBe(AT);
    expect(data.issues).toEqual([]);
    expect(data.settings).toEqual(workspace.settings);
    expect(data.ingredients.map((item) => item.name)).toEqual(['Flour', 'Eggs', 'Old butter']);
    expect([...deleted]).toEqual([['used', '2026-12-01T00:00:00Z']]);
    expect(data.cakes[0]).toMatchObject({ name: 'Lemon cake', type: 'dessert', tinCm: null, description: 'Fresh 🍋', onMenu: false, myPrice: 48 });
    const before = costCake(cake, (id) => workspace.ingredients.find((item) => item.id === id), workspace.settings);
    const after = expectedCosts(data)[0]!.cost;
    expect(after.problems).toEqual([]);
    expect(after.total).toBe(before.total);
    expect(after.price).toBe(48);
  });

  it('keeps two ingredients apart whose ids would be the same in the file', async () => {
    // She restored a copy, and then brought the ingredient back that the copy was made from.
    const twice: Workspace = {
      ...workspace,
      ingredients: [
        { ...base, id: 'second', legacyId: 'first', name: 'Butter', price: 2, amount: 250, unit: 'g' },
        { ...base, id: 'first', name: 'Butter', price: 9, amount: 250, unit: 'g' },
      ],
      cakes: [
        { ...cake, id: 'a', legacyId: 'b', name: 'One', myPrice: null, lines: [{ ingredientId: 'second', amount: 250, unit: 'g' }] },
        { ...cake, id: 'b', name: 'Two', myPrice: null, lines: [{ ingredientId: 'first', amount: 250, unit: 'g' }] },
      ],
    };
    const { data } = await readCopy(await toBackup(twice, AT));
    expect(expectedCosts(data).map(({ cost }) => cost.ingredients)).toEqual([2, 9]);
    expect((await copyOf(twice, AT)).problems).toEqual([]);
  });

  it('leaves a unit that she still has to check as it is', async () => {
    const unclear: Workspace = { ...workspace, cakes: [{ ...cake, lines: [{ ingredientId: 'new-2', amount: 200, unit: 'g' }] }] };
    const { data } = await readCopy(await toBackup(unclear, AT));
    expect(data.cakes[0]!.lines[0]!.unit).toBe('g');
    expect(expectedCosts(data)[0]!.cost.problems).toHaveLength(1);
  });

  it('holds what isn’t complete, and says so', async () => {
    const gaps = {
      ...workspace, ingredients: [{ ...workspace.ingredients[0]!, amount: null }],
      cakes: [{ ...cake, name: ' Spaces ', lines: [
        { ingredientId: null, amount: 1, unit: 'g' as const }, { ingredientId: 'new-1', amount: null, unit: 'kg' as const },
      ] }, { ...cake, id: 'none', name: 'No lines', lines: [] }],
    };
    const { text, problems } = await copyOf(gaps, AT);
    expect(problems).toEqual([]);
    const { data } = await readCopy(text);
    expect(data.cakes.map(({ name }) => name)).toEqual([' Spaces ', 'No lines']);
    expect(data.issues).toEqual([
      { where: 'Flour', message: 'Enter the package amount.' },
      { where: ' Spaces ', message: 'An ingredient is missing. Choose one.' },
      { where: ' Spaces ', message: 'Enter the amount of Flour.' },
    ]);
  });

  it('says as of when, if it was made without a connection', async () => {
    expect((await readCopy(await toBackup(workspace, AT, '2026-12-20T08:00:00.000Z'))).asOf).toBe('2026-12-20T08:00:00.000Z');
    expect((await readCopy(await toBackup(workspace, AT))).asOf).toBeNull();
  });

  it('may have been laid out again or begin with a byte-order mark', async () => {
    const text = await toBackup(workspace, AT);
    const plain = await readCopy(text);
    expect(await readCopy(`\uFEFF${text}`)).toEqual(plain);
    expect(await readCopy(JSON.stringify(JSON.parse(text)))).toEqual(plain);
  });
});

describe('the check before a copy is saved', () => {
  it('finds nothing wrong with a sound account', async () => {
    expect((await copyOf(workspace, AT)).problems).toEqual([]);
  });
  it('notices what the file can’t hold', async () => {
    const nothing = { ...workspace, ingredients: [{ ...workspace.ingredients[0]!, price: Number.NaN }], cakes: [] };
    expect((await copyOf(nothing, AT)).problems).not.toEqual([]);
    const unknown = { ...workspace, ingredients: [{ ...workspace.ingredients[0]!, unit: 'cup' as 'g' }], cakes: [] };
    expect((await copyOf(unknown, AT)).problems).not.toEqual([]);
  });
  it('notices what would come back changed', async () => {
    // A line whose ingredient isn't here any more would lose it.
    const ghost = { ...workspace, cakes: [{ ...cake, lines: [{ ingredientId: 'nowhere', amount: 1, unit: 'g' as const }] }] };
    expect((await copyOf(ghost, AT)).problems).toEqual(['Lemon cake is different: ingredients.']);
  });
});

describe('a file that isn’t whole', () => {
  type Row = Record<string, unknown>;
  type Raw = Row & { settings: Row; ingredients: Row[]; recipes: (Row & { lines: Row[] })[] };
  const DAMAGED = 'This copy is damaged, so nothing was restored.';

  /** Changed, and with a checksum that fits: what the checks of the content alone notice. */
  async function changed(change: (raw: Raw) => unknown): Promise<string> {
    const { checksum: _old, ...content } = JSON.parse(await toBackup(workspace, AT)) as Raw;
    change(content as Raw);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(content)));
    return JSON.stringify({ ...content, checksum: Buffer.from(digest).toString('hex') });
  }

  it('is still fine when nothing was changed', async () => {
    await expect(readCopy(await changed(() => {}))).resolves.toMatchObject({ savedAt: AT });
  });

  it.each<[string, (raw: Raw) => unknown]>([
    ['no settings', (raw) => delete (raw as Row).settings],
    ['a cost missing', (raw) => delete raw.settings.hourlyRate],
    ['a cost that is text', (raw) => { raw.settings.box = '1,50'; }],
    ['no title for the menu', (raw) => { raw.settings.menuTitle = ''; }],
    ['no ingredients', (raw) => delete (raw as Row).ingredients],
    ['no cakes', (raw) => delete (raw as Row).recipes],
    ['a cake without its lines', (raw) => delete (raw.recipes[0] as Row).lines],
    ['a cake that isn’t one', (raw) => raw.recipes.push(null as never)],
    ['an ingredient that isn’t one', (raw) => raw.ingredients.push('Flour' as never)],
    ['a line that isn’t one', (raw) => raw.recipes[0]!.lines.push([] as never)],
    ['an unknown unit in the pantry', (raw) => { raw.ingredients[0]!.unit = 'cup'; }],
    ['an unknown unit in a recipe', (raw) => { raw.recipes[0]!.lines[0]!.unit = 'cup'; }],
    ['an unknown type', (raw) => { raw.recipes[0]!.type = 'pie'; }],
    ['a line for an ingredient that isn’t there', (raw) => { raw.recipes[0]!.lines[0]!.ingredientId = 'gone'; }],
    ['two ingredients with the same id', (raw) => { raw.ingredients[1]!.id = raw.ingredients[0]!.id; }],
    ['two cakes with the same id', (raw) => raw.recipes.push(raw.recipes[0]!)],
    ['a price below 0', (raw) => { raw.ingredients[0]!.price = -1; }],
    ['a price of 0 for a cake', (raw) => { raw.recipes[0]!.myPrice = 0; }],
    ['an amount of 0', (raw) => { raw.recipes[0]!.lines[0]!.amount = 0; }],
    ['no name', (raw) => { raw.recipes[0]!.name = ' '; }],
    ['a day that doesn’t exist', (raw) => { raw.ingredients[0]!.checked = '2026-02-31'; }],
    ['a description that is too long', (raw) => { raw.recipes[0]!.description = 'a'.repeat(161); }],
    ['a switch that is neither', (raw) => { raw.recipes[0]!.menuVisible = 'yes'; }],
    ['no version', (raw) => delete raw.version],
    ['something unknown in the file', (raw) => { raw.photos = []; }],
    ['something unknown in her costs', (raw) => { raw.settings.tax = 23; }],
    ['something unknown in an ingredient', (raw) => { raw.ingredients[0]!.shop = 'Continente'; }],
    ['something unknown in a cake', (raw) => { raw.recipes[0]!.photo = 'a.png'; }],
    ['something unknown in a line', (raw) => { raw.recipes[0]!.lines[0]!.note = 'sifted'; }],
  ])('is refused: %s', async (_, change) => {
    await expect(readCopy(await changed(change))).rejects.toThrow(DAMAGED);
  });

  it('is refused when anything was changed by hand, or is cut off', async () => {
    const text = await toBackup(workspace, AT);
    await expect(readCopy(text.replace('0.89', '0.98'))).rejects.toThrow(DAMAGED);
    await expect(readCopy(text.replace('Lemon', 'Lemom'))).rejects.toThrow(DAMAGED);
    const { checksum: _checksum, ...without } = JSON.parse(text) as Raw;
    await expect(readCopy(JSON.stringify(without))).rejects.toThrow(DAMAGED);
    // Nor does it pass for a file of the old app.
    const { app: _app, ...nameless } = JSON.parse(text) as Raw;
    await expect(readCopy(JSON.stringify(nameless))).rejects.toThrow(DAMAGED);
    for (const part of [0.1, 0.5, 0.999]) await expect(readCopy(text.slice(0, text.length * part))).rejects.toThrow(DAMAGED);
  });

  it('is refused by an older Fofa, which can’t know what is new in it', async () => {
    const newer = 'This copy is from a newer Fofa. Update Fofa first.';
    await expect(readCopy(await changed((raw) => { raw.version = 3; raw.photos = []; }))).rejects.toThrow(newer);
    await expect(readCopy('{"app":"Fofa","version":3,"everything":"else"}')).rejects.toThrow(newer);
  });

  it('is told from one that never was a copy', async () => {
    for (const text of ['', 'hello', '{"a":1}', 'null', '[]', '{"ingredients":[],"recipes":[]}', '{"app":"Other","ingredients":[],"recipes":[{}]}']) {
      await expect(readCopy(text)).rejects.toThrow('This file isn’t a copy from Fofa. Choose the Fofa copy you saved.');
    }
  });
});

describe('a file of the old app', () => {
  it('is read as before', async () => {
    for (const json of [sampleJson, messyJson]) {
      expect(await readCopy(json)).toMatchObject({ data: parseLegacy(json), savedAt: null, asOf: null, deleted: new Map() });
    }
    expect((await readCopy(sampleJson)).data.repairs).toEqual([]);
  });

  it('says what was repaired', async () => {
    const old = {
      settings: { hourlyRate: '13,5', box: 'cheap' },
      ingredients: [{ id: 'e', name: 'Eggs', price: 2, amount: 12, unit: 'piece' }, { id: 'f', name: 'Flour', price: 1, amount: 1, unit: 'cup' }, 'Salt'],
      recipes: [
        { id: 'c', name: 'Cake', type: 'pie', description: 'a'.repeat(170), box: 1, energy: 1, delivery: 0, labourHours: 1, markup: 60,
          lines: [{ ingredientId: 'e', amount: 3, unit: 'g' }, null] },
        { id: 'd', name: 'Tart', type: 'dessert', tinCm: 20 },
      ],
    };
    expect((await readCopy(JSON.stringify(old))).data.repairs).toEqual([
      { where: 'Your usual costs', message: 'Box, energy, delivery and markup couldn’t be read. They are the usual ones now.' },
      { where: 'Your menu', message: 'There was no title. It’s “Menu” now.' },
      { where: 'Flour', message: 'The unit couldn’t be read. It’s g now.' },
      { where: 'Your pantry', message: '1 ingredient couldn’t be read, and is left out.' },
      { where: 'Cake', message: 'The type couldn’t be read. It’s a cake now.' },
      { where: 'Cake', message: 'There was no tin size. It’s 18 cm now.' },
      { where: 'Cake', message: 'The description was too long, and is cut.' },
      { where: 'Cake', message: 'It didn’t say whether it’s on the menu. It is now.' },
      { where: 'Cake', message: 'The unit of Eggs didn’t fit. It’s piece now.' },
      { where: 'Cake', message: '1 ingredient couldn’t be read, and is left out.' },
      { where: 'Tart', message: 'It didn’t say whether it’s on the menu. It is now.' },
      { where: 'Tart', message: 'The recipe couldn’t be read.' },
      { where: 'Tart', message: 'Box, energy, delivery, your hours and markup couldn’t be read. They are the usual ones now.' },
    ]);
  });

  it('says when a whole list is missing, and when two have the same id', async () => {
    const row = { price: 1, amount: 1, unit: 'kg' };
    const settings = SAMPLE.settings;
    const repairsOf = async (old: object) => (await readCopy(JSON.stringify({ settings, ...old }))).data.repairs;
    expect(await repairsOf({ ingredients: [{ id: 'a', name: 'Flour', ...row }] }))
      .toEqual([{ where: 'Your cakes', message: 'The list couldn’t be read.' }]);
    expect(await repairsOf({ recipes: [SAMPLE.recipes[0]] }))
      .toEqual([{ where: 'Your pantry', message: 'The list couldn’t be read.' }]);
    expect(await repairsOf({ recipes: [], ingredients: [{ id: 'a', name: 'Flour', ...row }, { id: 'a', name: 'Rye', ...row }] }))
      .toEqual([{ where: 'Rye', message: 'It had the same id as Flour. Recipes with either of them use Flour now.' }]);
  });
});
