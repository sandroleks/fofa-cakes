// The test that matters most: what she saves as a copy comes back, all of it.
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { remove, saveIngredient, saveSettings, trySave } from '../../src/data/changes';
import { loadWorkspace, type Workspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS } from '../../src/domain/types';
import { copyOf, NotEmptyError, readCopy, restorer } from '../../src/import/backup';
import { parseLegacy } from '../../src/import/legacy';
import { moveToAccount } from '../../src/import/move';
import { messyJson, sampleJson } from '../helpers/fixtures';
import { newAccount } from './accounts';

/** Everything she can see, without the ids and versions, which are new in another account. */
function whatSheSees({ settings, ingredients, cakes }: Workspace) {
  const byId = new Map(ingredients.map((item) => [item.id, item]));
  const bare = ({ id: _id, legacyId: _legacyId, deletedAt, ...rest }: Workspace['ingredients'][number]) => ({ ...rest, deleted: deletedAt !== null });
  const used = new Set(cakes.flatMap((cake) => cake.lines.map((line) => line.ingredientId)));
  return {
    settings,
    ingredients: ingredients.filter((item) => item.deletedAt === null || used.has(item.id)).map(bare)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    cakes: cakes.map(({ id: _id, legacyId: _legacyId, version: _version, ...cake }) => {
      const cost = costCake(cake, (id) => byId.get(id), settings);
      return {
        ...cake,
        lines: cake.lines.map(({ ingredientId, ...line }) => ({ ...line, ingredient: ingredientId === null ? null : bare(byId.get(ingredientId)!) })),
        cost: { ...cost, lines: cost.lines.map((line) => [line.cost, line.problem]), problems: cost.problems.length },
      };
    }),
  };
}

const ingredient = (name: string, price: number) => ({
  id: randomUUID(), legacyId: null, name, price, amount: 250, unit: 'g' as const, note: '', checkedOn: '2026-12-01', deletedAt: null,
});

/** Old data, odd data, things made in the app, an ingredient that was deleted, and costs of her own. */
async function fill(client: SupabaseClient): Promise<Workspace> {
  await moveToAccount(client, parseLegacy(sampleJson));
  await moveToAccount(client, parseLegacy(messyJson));
  await saveSettings(client, { hourlyRate: 13.37, box: 2.1, energy: 1.05, delivery: 3, markup: 72.5, menuTitle: 'Bolos da Oksana 🍰' });
  const butter = ingredient('Manteiga', 2.49);
  const old = ingredient('Manteiga', 1.99);
  await saveIngredient(client, butter);
  await saveIngredient(client, old);
  await trySave(client, {
    ...newCake(randomUUID(), DEFAULT_SETTINGS), name: 'Торт “Наполеон”', tinCm: null, description: 'Très fin, “à l’ancienne” 🥮', weightLabel: '≈ 1,5 kg',
    onMenu: true, myPrice: 0.1 + 0.2, labourHours: 1.75,
    lines: [{ ingredientId: butter.id, amount: 896.2962962962963, unit: 'g' }, { ingredientId: old.id, amount: 0.01493827160493827, unit: 'kg' },
      { ingredientId: butter.id, amount: 3, unit: 'piece' }],
  });
  await remove(client, 'ingredients', old.id);
  return loadWorkspace(client);
}

describe('a copy', () => {
  it('comes back in a second, empty account: every cake, ingredient, cost and price', async () => {
    const before = await fill(await newAccount({ member: true }));
    expect(before.cakes.length).toBe(8);
    const { text, problems } = copyOf(before, '2026-12-22T10:00:00.000Z');
    expect(problems).toEqual([]);

    const second = await newAccount({ member: true });
    // She has looked at her usual costs there already.
    await saveSettings(second, { ...DEFAULT_SETTINGS, hourlyRate: 99 });
    const report = await restorer(second, readCopy(text))();
    expect(report).toMatchObject({ cakes: 8, problems: [] });
    const after = await loadWorkspace(second);
    expect(whatSheSees(after)).toEqual(whatSheSees(before));
    expect(after.ingredients.filter((item) => item.deletedAt !== null).map((item) => item.price)).toEqual([1.99]);

    // And a copy of that is the same again.
    const third = await newAccount({ member: true });
    await restorer(third, readCopy(copyOf(after, '').text))();
    expect(whatSheSees(await loadWorkspace(third))).toEqual(whatSheSees(before));
  });

  it('comes back in the same account once she has deleted everything there', async () => {
    const client = await newAccount({ member: true });
    const before = await fill(client);
    const { text } = copyOf(before, '');
    const empty = async () => {
      const { cakes, ingredients } = await loadWorkspace(client);
      for (const { id } of cakes) await remove(client, 'cakes', id);
      for (const item of ingredients) if (item.deletedAt === null) await remove(client, 'ingredients', item.id);
    };
    for (let time = 0; time < 2; time += 1) {
      await empty();
      expect((await restorer(client, readCopy(text))()).problems).toEqual([]);
      const { settings, cakes, ingredients } = whatSheSees(await loadWorkspace(client));
      expect({ settings, cakes, ingredients }).toEqual(whatSheSees(before));
    }
  });

  it('is never added twice when an answer got lost', async () => {
    const before = await fill(await newAccount({ member: true }));
    const client = await newAccount({ member: true });
    const restore = restorer(client, readCopy(copyOf(before, '').text));
    const { rpc } = client;
    client.rpc = (async (...args: Parameters<typeof rpc>) => {
      await rpc.apply(client, args);
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof rpc;
    await expect(restore()).rejects.toThrow('Failed to fetch');
    client.rpc = rpc;
    expect((await restore()).problems).toEqual([]);
    expect(whatSheSees(await loadWorkspace(client))).toEqual(whatSheSees(before));
  });

  it('is refused by an account that has something already, and changes nothing there', async () => {
    const client = await newAccount({ member: true });
    await saveIngredient(client, ingredient('Flour', 1));
    const before = await loadWorkspace(client);
    await expect(restorer(client, readCopy(sampleJson))()).rejects.toThrow(NotEmptyError);
    expect(await loadWorkspace(client)).toEqual(before);
  });
});
