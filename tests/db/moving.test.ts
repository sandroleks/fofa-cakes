import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadWorkspace, type Workspace } from '../../src/data/workspace';
import { parseLegacy } from '../../src/import/legacy';
import { findProblems, moveToAccount } from '../../src/import/move';
import { messyJson, sampleJson } from '../helpers/fixtures';
import { newAccount } from './accounts';

const PRIVATE_EXPORT = 'private/export.json';

async function expectCleanMove(json: string) {
  const client = await newAccount({ member: true });
  const data = parseLegacy(json);

  const first = await moveToAccount(client, data);
  expect(first).toMatchObject({ cakes: data.cakes.length, ingredients: data.ingredients.length, problems: [] });
  const before = await loadWorkspace(client);
  expect(before.settings).toEqual(data.settings);

  expect((await moveToAccount(client, data)).problems).toEqual([]);
  expect(await loadWorkspace(client)).toEqual(before);
  return { data, before };
}

describe('moving old data', () => {
  it('moves the sample data once', () => expectCleanMove(sampleJson));
  it('moves incomplete data without losing rows', () => expectCleanMove(messyJson));
  it.skipIf(!existsSync(PRIVATE_EXPORT))('moves the real export', () =>
    expectCleanMove(readFileSync(PRIVATE_EXPORT, 'utf8')));

  it('moves text holding half an emoji or an empty character', async () => {
    const { before } = await expectCleanMove(JSON.stringify({
      settings: { menuTitle: `${'m'.repeat(39)}🍰` },
      ingredients: [{ id: 'i', name: 'Flo\u0000ur \ud83c', note: '\u0000', price: 1, amount: 1, unit: 'kg' }],
      recipes: [{
        id: 'r', name: 'Cake \udf70', description: `${'a'.repeat(159)}🍰`, weightLabel: '1\u0000 kg',
        lines: [{ ingredientId: 'i', amount: 100, unit: 'g' }],
      }],
    }));
    expect(before.cakes[0]!.description).toBe(`${'a'.repeat(159)}🍰`);
  });

  it('notices a missing cake and a different price', async () => {
    const { data, before } = await expectCleanMove(messyJson);
    expect(findProblems(data, { ...before, cakes: before.cakes.slice(1) })).toEqual(['Scaled is missing.']);
    expect(findProblems(data, { ...before, settings: { ...before.settings, hourlyRate: 99 } })).toEqual([
      'The setting “Hourly rate” is different in your account, and the old one wasn\'t moved.',
      "Scaled doesn't cost the same as before.",
    ]);
  });

  it('lists every difference in a second file and adds only the new cake', async () => {
    const client = await newAccount({ member: true });
    await moveToAccount(client, parseLegacy(messyJson));
    const before = await loadWorkspace(client);

    const edited = JSON.parse(messyJson);
    edited.settings.markup = 80;
    edited.ingredients[1].note = 'semi'; // Milk
    edited.ingredients[4].price = 5; // Second flour, used by no cake
    edited.recipes[0].name = 'Scaled v2';
    edited.recipes[0].lines[0].amount = 150;
    edited.recipes.unshift({
      id: 'brand-new', name: 'Brand new', type: 'cake', tinCm: 20,
      lines: [{ ingredientId: 'eggs', amount: 2, unit: 'piece' }],
    });
    const report = await moveToAccount(client, parseLegacy(JSON.stringify(edited)));

    expect(report.problems).toEqual([
      'The setting “Markup” is different in your account, and the old one wasn\'t moved.',
      'Milk in the pantry is different: note.',
      'Second flour in the pantry is different: price.',
      'Scaled v2 is different: name, markup, ingredients.',
      "Scaled v2 doesn't cost the same as before.",
      // The default markup changed, so every cake that has no markup of its own differs.
      'Priced is different: markup.',
      'Free is different: markup.',
      "Free doesn't cost the same as before.",
      'Untitled cake is different: markup.',
      "Untitled cake doesn't cost the same as before.",
      'Typed price is different: markup.',
      "Typed price doesn't cost the same as before.",
      'Minus price is different: markup.',
      "Minus price doesn't cost the same as before.",
    ]);
    const after = await loadWorkspace(client);
    expect(after.settings).toEqual(before.settings);
    expect(after.ingredients).toEqual(before.ingredients);
    expect(after.cakes.slice(0, -1)).toEqual(before.cakes);
    expect(after.cakes.at(-1)?.name).toBe('Brand new');
  });
});

describe('findProblems', () => {
  it('reports a deleted ingredient, swapped lines, a changed ingredient, and a changed menu choice', async () => {
    const client = await newAccount({ member: true });
    const data = parseLegacy(messyJson);
    await moveToAccount(client, data);
    const before = await loadWorkspace(client);
    const idOf = (legacyId: string) => before.ingredients.find((item) => item.legacyId === legacyId)!.id;
    const withCake = (change: (cake: Workspace['cakes'][number]) => Workspace['cakes'][number]): Workspace => ({
      ...before,
      cakes: before.cakes.map((cake) => (cake.legacyId === 'scaled' ? change(cake) : cake)),
    });

    expect(findProblems(data, {
      ...before,
      ingredients: before.ingredients.map((item) =>
        item.legacyId === 'flour' ? { ...item, deletedAt: '2026-12-22T00:00:00Z' } : item),
    })).toEqual(['Flour was deleted in your account.']);

    expect(findProblems(data, withCake((cake) => ({ ...cake, lines: [cake.lines[1]!, cake.lines[0]!, cake.lines[2]!] }))))
      .toEqual(['Scaled is different: ingredients.']);

    expect(findProblems(data, withCake((cake) => ({
      ...cake, lines: [{ ...cake.lines[0]!, ingredientId: idOf('flour#2') }, cake.lines[1]!, cake.lines[2]!],
    })))).toEqual(['Scaled is different: ingredients.', "Scaled doesn't cost the same as before."]);

    // A line that had no ingredient must not have gained one made in the app.
    const madeInApp = { ...before.ingredients[0]!, id: 'made-in-app', legacyId: null, price: 0, deletedAt: null };
    expect(findProblems(data, {
      ...before,
      ingredients: [...before.ingredients, madeInApp],
      cakes: before.cakes.map((cake) => (cake.legacyId === 'broken'
        ? { ...cake, lines: [{ ...cake.lines[0]!, ingredientId: madeInApp.id }, ...cake.lines.slice(1)] }
        : cake)),
    })).toEqual(['Untitled cake is different: ingredients.']);

    expect(findProblems(data, withCake((cake) => ({ ...cake, onMenu: true }))))
      .toEqual(['Scaled is different: menu choice.']);
  });
});

describe('import_legacy refuses bad input', () => {
  const settings = { hourly_rate: 12, box: 1, energy: 1, delivery: 0, markup: 60, menu_title: 'Menu' };
  const ingredient = { legacy_id: 'x', name: 'X', price: 1, amount: 1, unit: 'kg', note: '', checked_on: null };
  const cake = {
    legacy_id: 'c', name: 'C', type: 'cake', tin_cm: 18, description: '', weight_label: '', on_menu: false,
    box: 1, energy: 1, delivery: 0, labour_hours: 0, markup: 60, my_price: null,
  };

  it.each([
    ['cakes missing', { settings, ingredients: [ingredient] }],
    ['ingredients missing', { settings, cakes: [{ ...cake, lines: [] }] }],
    ['a cake without lines', { settings, ingredients: [ingredient], cakes: [cake] }],
  ])('gives an error and writes nothing when %s', async (_, payload) => {
    const client = await newAccount({ member: true });
    const { error } = await client.rpc('import_legacy', { p_data: payload });
    expect(error?.code).toBe('22023');

    const [saved, pantry, cakes] = await Promise.all([
      client.from('settings').select('id'),
      client.from('ingredients').select('id'),
      client.from('cakes').select('id'),
    ]);
    expect([saved.data?.length, pantry.data?.length, cakes.data?.length]).toEqual([0, 0, 0]);
  });
});
