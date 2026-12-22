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
});
