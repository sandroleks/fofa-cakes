import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { deletedCakes, remove, restore, saveIngredient, saveSettings, trySave } from '../../src/data/changes';
import { loadWorkspace } from '../../src/data/workspace';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient } from '../../src/domain/types';
import { direct, newAccount } from './accounts';

const flour: Ingredient = {
  id: randomUUID(), legacyId: null, name: ' Flour ', price: 0.89, amount: 1, unit: 'kg', note: '', checkedOn: '2026-12-22', deletedAt: null,
};

describe('changes', () => {
  let client: SupabaseClient;
  let cake: Cake;

  beforeAll(async () => {
    client = await newAccount({ member: true });
    await saveIngredient(client, flour);
    cake = { ...newCake(randomUUID(), DEFAULT_SETTINGS), name: 'Lemon cake', lines: [{ ingredientId: flour.id, amount: 500, unit: 'g' }] };
  });

  it('adds and changes an ingredient, keeping its old id', async () => {
    await direct("update public.ingredients set legacy_id = 'i-flour' where id = $1", [flour.id]);
    await saveIngredient(client, { ...flour, price: 0.99 });
    const { ingredients } = await loadWorkspace(client);
    expect(ingredients).toEqual([{ ...flour, name: 'Flour', price: 0.99, legacyId: 'i-flour' }]);
  });

  it('saves settings again and again in one row', async () => {
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 13.5 });
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 14, menuTitle: 'Cakes' });
    expect((await loadWorkspace(client)).settings).toEqual({ ...DEFAULT_SETTINGS, hourlyRate: 14, menuTitle: 'Cakes' });
  });

  it('treats a retry after a lost reply as saved', async () => {
    expect(await trySave(client, cake)).toEqual({ kind: 'saved', version: 1 });
    expect(await trySave(client, cake)).toEqual({ kind: 'saved', version: 1 });
  });

  it('shows the other version when the cake was changed elsewhere', async () => {
    await trySave(client, { ...cake, version: 1, myPrice: 50 });
    const mine = { ...cake, version: 1, myPrice: 48 };
    const result = await trySave(client, mine);
    expect(result).toMatchObject({ kind: 'changed-elsewhere', theirs: { version: 2, myPrice: 50 } });
    expect(await trySave(client, { ...mine, version: 2 })).toEqual({ kind: 'saved', version: 3 });
  });

  it('hides, lists and restores a cake', async () => {
    await remove(client, 'cakes', cake.id);
    expect((await loadWorkspace(client)).cakes).toEqual([]);
    expect(await deletedCakes(client)).toMatchObject([{ id: cake.id, name: 'Lemon cake' }]);
    expect(await deletedCakes(client, new Date(Date.now() + 31 * 86_400_000))).toEqual([]);
    expect(await trySave(client, { ...cake, name: 'Mine', version: 4 })).toEqual({ kind: 'changed-elsewhere', theirs: null });
    await restore(client, 'cakes', cake.id);
    expect((await loadWorkspace(client)).cakes[0]).toMatchObject({ name: 'Lemon cake', lines: cake.lines });
  });

  it('keeps a deleted ingredient for the cakes that use it', async () => {
    await remove(client, 'ingredients', flour.id);
    const workspace = await loadWorkspace(client);
    expect(workspace.ingredients[0]!.deletedAt).not.toBeNull();
    expect(workspace.cakes[0]!.lines[0]!.ingredientId).toBe(flour.id);
  });

  it('fails loudly when nothing was changed', async () => {
    await expect(remove(client, 'cakes', randomUUID())).rejects.toThrow('No row in cakes was changed.');
  });
});

describe('lost replies and hidden ingredients', () => {
  it('treats a lost reply to an update at version 2 as saved, with an exact amount', async () => {
    const client = await newAccount({ member: true });
    const rice: Ingredient = {
      id: randomUUID(), legacyId: null, name: 'Rice', price: 1.5, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
    };
    await saveIngredient(client, rice);
    const recipe: Cake = {
      ...newCake(randomUUID(), DEFAULT_SETTINGS), name: 'Rice cake', lines: [{ ingredientId: rice.id, amount: 149.38271604938272, unit: 'g' }],
    };
    expect(await trySave(client, recipe)).toEqual({ kind: 'saved', version: 1 });
    const second = { ...recipe, version: 1, myPrice: 40 };
    expect(await trySave(client, second)).toEqual({ kind: 'saved', version: 2 });
    const third = { ...second, version: 2, myPrice: 41 };
    expect(await trySave(client, third)).toEqual({ kind: 'saved', version: 3 });
    expect(await trySave(client, third)).toEqual({ kind: 'saved', version: 3 });
    expect((await loadWorkspace(client)).cakes[0]!.lines[0]!.amount).toBe(149.38271604938272);
  });

  it('shows an ingredient deleted elsewhere again when she saves it, keeping its id', async () => {
    const client = await newAccount({ member: true });
    const sugar: Ingredient = {
      id: randomUUID(), legacyId: null, name: 'Sugar', price: 1, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
    };
    await saveIngredient(client, sugar);
    await remove(client, 'ingredients', sugar.id);
    await saveIngredient(client, { ...sugar, price: 1.2 });
    const { ingredients } = await loadWorkspace(client);
    expect(ingredients).toEqual([{ ...sugar, price: 1.2, deletedAt: null }]);
  });
});
