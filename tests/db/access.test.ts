import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { isMember, loadWorkspace } from '../../src/data/workspace';
import {
  anonymous, asUser, CHANGES, direct, newAccount, rowsOf, storeOneOfEach, TABLES, userOf,
} from './accounts';

const DENIED = '42501';

describe('access', () => {
  let oksana: SupabaseClient;
  let other: SupabaseClient;
  let outsider: SupabaseClient;
  let hers: Awaited<ReturnType<typeof storeOneOfEach>>;

  beforeAll(async () => {
    [oksana, other, outsider] = await Promise.all([
      newAccount({ member: true }), newAccount({ member: true }), newAccount({ member: false }),
    ]);
    hers = await storeOneOfEach(oksana);
  });

  it.each(TABLES)('hides %s from everyone else', async (table) => {
    expect((await oksana.from(table).select('id')).data).not.toHaveLength(0);
    expect((await other.from(table).select('id')).data).toEqual([]);
    expect((await outsider.from(table).select('id')).data).toEqual([]);
    expect((await anonymous().from(table).select('id')).error?.code).toBe(DENIED);
  });

  it('stops another member changing her cakes', async () => {
    const cake = (await loadWorkspace(oksana)).cakes[0]!;
    const { data } = await other.from('cakes').update({ name: 'Changed' }).eq('id', cake.id).select();
    expect(data).toEqual([]);
    expect((await loadWorkspace(oksana)).cakes[0]!.name).toBe('Basque cheesecake');
  });

  it('stops a row being added in her name', async () => {
    const { data } = await oksana.auth.getUser();
    const { error } = await other.from('ingredients').insert({ user_id: data.user!.id, name: 'Salt', price: 1, unit: 'g' });
    expect(error?.code).toBe(DENIED);
  });

  it('lets an outsider store nothing', async () => {
    expect(await isMember(outsider)).toBe(false);
    expect(await isMember(oksana)).toBe(true);
    const { error } = await outsider.from('ingredients').insert({ name: 'Salt', price: 1, unit: 'g' });
    expect(error?.code).toBe(DENIED);
  });

  it('never lets the app erase a cake', async () => {
    const { error } = await oksana.from('cakes').delete().eq('name', 'Basque cheesecake');
    expect(error?.code).toBe(DENIED);
  });

  describe('another member', () => {
    let herId: string;
    let otherId: string;
    let before: Awaited<ReturnType<typeof rowsOf>>;

    beforeAll(async () => {
      herId = (await userOf(oksana)).id;
      otherId = (await userOf(other)).id;
      before = await rowsOf(herId);
    });

    const rowInHerName = {
      settings: () => ({ box: 1, energy: 1, delivery: 0, markup: 60, hourly_rate: 1, menu_title: 'Mine' }),
      ingredients: () => ({ name: 'Salt', price: 1, unit: 'g' }),
      cakes: () => ({ name: 'Cake', type: 'cake', box: 1, energy: 1, delivery: 0, markup: 60, labour_hours: 1 }),
      cake_ingredients: () => ({ cake_id: hers.cakes, ingredient_id: hers.ingredients, unit: 'g', position: 2 }),
    };

    it.each(TABLES)('adds nothing to her %s', async (table) => {
      const { error } = await other.from(table).insert({ ...rowInHerName[table](), user_id: herId });
      expect(error?.code).toBe(DENIED);
      expect(await rowsOf(herId)).toEqual(before);
    });

    it.each(Object.entries(CHANGES))('changes nothing in her %s', async (table, change) => {
      const { data } = await other.from(table).update({ updated_at: new Date().toISOString() })
        .eq('id', hers[table as keyof typeof CHANGES]).select('id');
      expect(data).toEqual([]);
      expect((await asUser(otherId, change)).rowCount).toBe(0);
      expect(await rowsOf(herId)).toEqual(before);
    });

    it('neither changes nor deletes her recipe lines', async () => {
      const changed = await other.from('cake_ingredients').update({ amount: 99 }).eq('id', hers.cake_ingredients);
      expect(changed.error?.code).toBe(DENIED);
      const deleted = await other.from('cake_ingredients').delete().eq('id', hers.cake_ingredients).select('id');
      expect(deleted.data).toEqual([]);
      expect((await asUser(otherId, 'delete from public.cake_ingredients')).rowCount).toBe(0);
      expect(await rowsOf(herId)).toEqual(before);
    });
  });

  it.each(['settings', 'ingredients', 'cakes'] as const)('never hands her %s to another account', async (table) => {
    const herId = (await userOf(oksana)).id;
    const otherId = (await userOf(other)).id;
    const { error } = await oksana.from(table).update({ user_id: otherId }).eq('id', hers[table]);
    expect(error?.code).toBe(DENIED);
    await expect(asUser(herId, `update public.${table} set user_id = '${otherId}'`))
      .rejects.toMatchObject({ code: DENIED });
  });

  it('keeps a recipe line from pointing at another account\'s cake or ingredient', async () => {
    const neighbour = await newAccount({ member: true });
    const theirs = await storeOneOfEach(neighbour);
    const line = { amount: 1, unit: 'g', position: 2 };

    const theirCake = await oksana.from('cake_ingredients')
      .insert({ ...line, cake_id: theirs.cakes, ingredient_id: hers.ingredients });
    expect(theirCake.error?.code).toBe('23503');
    const theirIngredient = await oksana.from('cake_ingredients')
      .insert({ ...line, cake_id: hers.cakes, ingredient_id: theirs.ingredients });
    expect(theirIngredient.error?.code).toBe('23503');
    expect((await direct('select id from public.cake_ingredients where ingredient_id = $1', [theirs.ingredients])).rowCount)
      .toBe(1);
  });

  it.each([
    ['is_member', {}],
    ['save_cake', { p_cake: { lines: [] } }],
    ['import_legacy', { p_data: {} }],
  ])('lets nobody call %s without signing in', async (name, args) => {
    const { error } = await anonymous().rpc(name, args);
    // The message too: a later rule would also answer 42501 and hide a lost one.
    expect(error).toMatchObject({ code: DENIED, message: `permission denied for function ${name}` });
  });
});
