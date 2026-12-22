import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { isMember, loadWorkspace } from '../../src/data/workspace';
import { anonymous, newAccount } from './accounts';

const TABLES = ['settings', 'ingredients', 'cakes', 'cake_ingredients'];
const DENIED = '42501';

describe('access', () => {
  let oksana: SupabaseClient;
  let other: SupabaseClient;
  let outsider: SupabaseClient;

  beforeAll(async () => {
    [oksana, other, outsider] = await Promise.all([
      newAccount({ member: true }), newAccount({ member: true }), newAccount({ member: false }),
    ]);
    const costs = { box: 1.5, energy: 0.8, delivery: 0, markup: 60 };
    const settings = await oksana.from('settings').insert({ ...costs, hourly_rate: 12, menu_title: 'Menu' });
    const flour = await oksana.from('ingredients')
      .insert({ name: 'Flour', price: 0.89, amount: 1, unit: 'kg' }).select('id').single();
    const cake = await oksana.from('cakes')
      .insert({ ...costs, name: 'Basque cheesecake', type: 'cheesecake', labour_hours: 2.5 }).select('id').single();
    const line = await oksana.from('cake_ingredients')
      .insert({ cake_id: cake.data?.id, ingredient_id: flour.data?.id, amount: 20, unit: 'g', position: 1 });
    for (const { error } of [settings, flour, cake, line]) if (error) throw error;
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
});
