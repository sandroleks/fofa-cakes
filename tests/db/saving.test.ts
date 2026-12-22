import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CakeChangedError, saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import type { Cake } from '../../src/domain/types';
import { newAccount } from './accounts';

describe('saveCake', () => {
  let client: SupabaseClient;
  let cake: Cake;
  const stored = async () => (await loadWorkspace(client)).cakes.find((item) => item.id === cake.id)!;

  beforeAll(async () => {
    client = await newAccount({ member: true });
    const { data, error } = await client.from('ingredients')
      .insert({ name: 'Flour', price: 0.89, amount: 1, unit: 'kg' }).select('id').single();
    if (error) throw error;
    const line = { ingredientId: data.id as string, unit: 'g' as const };
    cake = {
      id: randomUUID(), legacyId: null, name: 'Lemon cake', type: 'cake', tinCm: 18,
      description: '', weightLabel: '', onMenu: false, box: 1.5, energy: 0.8, delivery: 0,
      labourHours: 2, markup: 60, myPrice: 48, version: 0,
      lines: [{ ...line, amount: 149.38271604938272 }, { ...line, amount: 20 }],
    };
    cake.version = await saveCake(client, cake);
  });

  it('gives back exactly what was saved', async () => {
    expect(await stored()).toEqual({ ...cake, version: 1 });
  });

  it('replaces the recipe and raises the version', async () => {
    cake = { ...cake, name: 'Lemon drizzle', myPrice: null, lines: [cake.lines[1]!] };
    cake.version = await saveCake(client, cake);
    expect(cake.version).toBe(2);
    expect(await stored()).toEqual(cake);
  });

  it('refuses an outdated version', async () => {
    await expect(saveCake(client, { ...cake, name: 'Old edit', version: 1 })).rejects.toThrow(CakeChangedError);
    expect((await stored()).name).toBe('Lemon drizzle');
  });

  it('changes nothing when one ingredient row fails', async () => {
    const broken = { ...cake, name: 'Half saved', lines: [cake.lines[0]!, { ...cake.lines[0]!, amount: -1 }] };
    await expect(saveCake(client, broken)).rejects.toMatchObject({ code: '23514' });
    expect(await stored()).toEqual(cake);
  });

  it('refuses a cake sent without its recipe', async () => {
    const { error } = await client.rpc('save_cake', {
      p_cake: {
        id: cake.id, name: 'No recipe', type: 'cake', tin_cm: 18, description: '', weight_label: '',
        on_menu: false, box: 1, energy: 1, delivery: 0, labour_hours: 1, markup: 60, my_price: null,
      },
      p_expected_version: cake.version,
    });
    expect(error?.code).toBe('22023');
    expect(await stored()).toEqual(cake);
  });

  it('refuses a new cake whose id is already taken', async () => {
    await expect(saveCake(client, { ...cake, name: 'Twin', version: 0 })).rejects.toThrow(CakeChangedError);
    expect(await stored()).toEqual(cake);
  });

  it('refuses to save a deleted cake', async () => {
    const gone = { ...cake, id: randomUUID(), version: 0 };
    gone.version = await saveCake(client, gone);
    const deleted = await client.from('cakes')
      .update({ deleted_at: new Date().toISOString() }).eq('id', gone.id).select('version').single();
    if (deleted.error) throw deleted.error;

    const edit = { ...gone, name: 'Back again', version: deleted.data.version as number };
    await expect(saveCake(client, edit)).rejects.toThrow(CakeChangedError);
    const after = await client.from('cakes').select('name, version').eq('id', gone.id).single();
    expect(after.data).toEqual({ name: gone.name, version: deleted.data.version });
  });

  it('stops another member saving her cake, as new or as an update', async () => {
    const other = await newAccount({ member: true });
    const theirs = { ...cake, name: 'Taken over', lines: [] };
    await expect(saveCake(other, { ...theirs, version: 0 })).rejects.toThrow(CakeChangedError);
    await expect(saveCake(other, theirs)).rejects.toThrow(CakeChangedError);
    expect(await stored()).toEqual(cake);
    expect((await loadWorkspace(other)).cakes).toEqual([]);
  });
});

describe('numbers', () => {
  it.each([
    ['a price that is not a number', { price: 'NaN', amount: 1 }],
    ['an endless amount', { price: 1, amount: 'Infinity' }],
  ])('refuses %s', async (_, numbers) => {
    const client = await newAccount({ member: true });
    const { error } = await client.from('ingredients').insert({ ...numbers, name: 'Flour', unit: 'kg' });
    expect(error?.code).toBe('23514');
  });
});
