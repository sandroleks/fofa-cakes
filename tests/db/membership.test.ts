import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isMember } from '../../src/data/workspace';
import {
  asUser, CHANGES, direct, newAccount, rowsOf, storeOneOfEach, TABLES, userOf,
} from './accounts';

const DENIED = '42501';

describe('membership', () => {
  it('ends every right when she is taken off the list, but keeps her rows', async () => {
    const client = await newAccount({ member: true });
    const hers = await storeOneOfEach(client);
    const { id, email } = await userOf(client);
    // While she is a member these statements do reach her rows.
    for (const change of Object.values(CHANGES)) expect((await asUser(id, change)).rowCount).toBe(1);
    expect((await asUser(id, 'delete from public.cake_ingredients')).rowCount).toBe(1);
    const before = await rowsOf(id);

    await direct('delete from private.members where email = $1', [email]);

    expect(await isMember(client)).toBe(false);
    for (const table of TABLES) {
      expect((await client.from(table).select('id')).data, table).toEqual([]);
    }
    for (const [table, change] of Object.entries(CHANGES)) {
      const { data } = await client.from(table).update({ updated_at: new Date().toISOString() })
        .eq('id', hers[table as keyof typeof CHANGES]).select('id');
      expect(data, table).toEqual([]);
      expect((await asUser(id, change)).rowCount, table).toBe(0);
    }
    const deleted = await client.from('cake_ingredients').delete().eq('id', hers.cake_ingredients).select('id');
    expect(deleted.data).toEqual([]);
    expect((await asUser(id, 'delete from public.cake_ingredients')).rowCount).toBe(0);
    const added = await client.from('ingredients').insert({ name: 'Salt', price: 1, unit: 'g' });
    expect(added.error?.code).toBe(DENIED);

    const cake = {
      id: randomUUID(), name: 'New', type: 'cake', tin_cm: 18, description: '', weight_label: '',
      on_menu: false, box: 1, energy: 1, delivery: 0, labour_hours: 1, markup: 60, my_price: null, lines: [],
    };
    const created = await client.rpc('save_cake', { p_cake: cake });
    expect(created.error?.code).toBe(DENIED);
    const updated = await client.rpc('save_cake', { p_cake: { ...cake, id: hers.cakes }, p_expected_version: 1 });
    expect(updated.error?.message).toBe('cake_changed');
    const imported = await client.rpc('import_legacy', {
      p_data: {
        settings: { hourly_rate: 12, box: 1, energy: 1, delivery: 0, markup: 60, menu_title: 'Menu' },
        ingredients: [], cakes: [],
      },
    });
    expect(imported.error?.code).toBe(DENIED);

    expect(await rowsOf(id)).toEqual(before);
    for (const table of TABLES) expect(before[table], table).toHaveLength(1);
  });

  it('does not count an account whose email is not confirmed', async () => {
    const client = await newAccount({ member: true });
    await storeOneOfEach(client);
    const { id } = await userOf(client);
    expect(await isMember(client)).toBe(true);

    // Sign-in needs a confirmed email, so it is cleared afterwards.
    await direct('update auth.users set email_confirmed_at = null where id = $1', [id]);

    expect(await isMember(client)).toBe(false);
    expect((await client.from('ingredients').select('id')).data).toEqual([]);
    const added = await client.from('ingredients').insert({ name: 'Salt', price: 1, unit: 'g' });
    expect(added.error?.code).toBe(DENIED);
  });
});
