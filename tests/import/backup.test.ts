import { expect, it } from 'vitest';
import type { Workspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { copyOf, readCopy, toBackup } from '../../src/import/backup';
import { parseLegacy } from '../../src/import/legacy';
import { expectedCosts } from '../../src/import/preview';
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

it('reads back with nothing lost and the same price', () => {
  const data = parseLegacy(toBackup(workspace, '2026-12-22T00:00:00Z'));
  expect(data.issues).toEqual([]);
  expect(data.settings).toEqual(workspace.settings);
  expect(data.ingredients.map((item) => item.name)).toEqual(['Flour', 'Eggs', 'Old butter']);
  expect(data.cakes[0]).toMatchObject({ name: 'Lemon cake', type: 'dessert', tinCm: null, description: 'Fresh 🍋', onMenu: false, myPrice: 48 });
  const before = costCake(cake, (id) => workspace.ingredients.find((item) => item.id === id), workspace.settings);
  const after = expectedCosts(data)[0]!.cost;
  expect(after.problems).toEqual([]);
  expect(after.total).toBe(before.total);
  expect(after.price).toBe(48);
});

it('says when it was made, and which ingredients she had deleted', () => {
  const copy = readCopy(toBackup(workspace, '2026-12-22T09:30:00.000Z'));
  expect(copy.savedAt).toBe('2026-12-22T09:30:00.000Z');
  expect([...copy.deleted]).toEqual([['used', '2026-12-01T00:00:00Z']]);
});

it('keeps two ingredients apart whose ids would be the same in the file', () => {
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
  const [one, two] = expectedCosts(parseLegacy(toBackup(twice, ''))).map(({ cost }) => cost.ingredients);
  expect([one, two]).toEqual([2, 9]);
  expect(copyOf(twice, '').problems).toEqual([]);
});

it('doesn’t repair a unit that she still has to check, as the old app’s files need', () => {
  const unclear: Workspace = { ...workspace, cakes: [{ ...cake, lines: [{ ingredientId: 'new-2', amount: 200, unit: 'g' }] }] };
  const copy = readCopy(toBackup(unclear, ''));
  expect(copy.data.cakes[0]!.lines[0]!.unit).toBe('g');
  expect(expectedCosts(copy.data)[0]!.cost.problems).toHaveLength(1);
  expect(copyOf(unclear, '').problems).toEqual([]);
});

it('checks itself before it is saved, for every odd shape', () => {
  expect(copyOf(workspace, '').problems).toEqual([]);
  const empty = { ...workspace, ingredients: [{ ...workspace.ingredients[0]!, amount: null }], cakes: [{ ...cake, name: ' Spaces ', lines: [
    { ingredientId: null, amount: null, unit: 'g' as const }, { ingredientId: 'new-1', amount: 0.1 + 0.2, unit: 'kg' as const },
  ] }] };
  expect(copyOf(empty, '').problems).toEqual([]);
});

it('reads the old app’s files too', () => {
  for (const json of [sampleJson, messyJson]) {
    expect(readCopy(json)).toEqual({ data: parseLegacy(json), savedAt: null, deleted: new Map() });
  }
});

it('refuses anything that isn’t a copy', () => {
  for (const text of ['', 'hello', '{"a":1}', 'null', '[]', '{"app":"Fofa","ingredients":[', '{"ingredients":[],"recipes":[]}']) {
    expect(() => readCopy(text)).toThrow();
  }
});
