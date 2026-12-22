import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { inject } from 'vitest';

const api = inject('api');
const options = { auth: { persistSession: false, autoRefreshToken: false } };

async function connect<T>(work: (db: pg.Client) => Promise<T>): Promise<T> {
  const db = new pg.Client({ connectionString: api.dbUrl });
  await db.connect();
  try {
    return await work(db);
  } finally {
    await db.end();
  }
}

/** Runs SQL over the direct connection, where the access rules don't apply. */
export function direct(text: string, values: unknown[] = []) {
  return connect((db) => db.query(text, values));
}

/**
 * Runs one statement with a signed-in user's rights, then undoes it. An API
 * update or delete needs a filter, which brings in the read rule too. Without
 * one, this reaches the change rules on their own.
 */
export function asUser(id: string, text: string, values: unknown[] = []) {
  return connect(async (db) => {
    await db.query('begin');
    try {
      await db.query("select set_config('request.jwt.claims', $1, true)",
        [JSON.stringify({ sub: id, role: 'authenticated' })]);
      await db.query('set local role authenticated');
      return await db.query(text, values);
    } finally {
      await db.query('rollback');
    }
  });
}

export async function userOf(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  return { id: data.user.id, email: data.user.email! };
}

/** A brand-new signed-in account. Only members may use Fofa. */
export async function newAccount({ member }: { member: boolean }): Promise<SupabaseClient> {
  const email = `${randomUUID()}@example.com`;
  const password = randomUUID();
  const admin = createClient(api.url, api.adminKey, options);
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;

  if (member) await direct('insert into private.members (email) values ($1)', [email]);

  const client = createClient(api.url, api.publicKey, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return client;
}

export function anonymous(): SupabaseClient {
  return createClient(api.url, api.publicKey, options);
}

const COSTS = { box: 1.5, energy: 0.8, delivery: 0, markup: 60 };

/** One row in every table, stored by this account. */
export async function storeOneOfEach(client: SupabaseClient) {
  const settings = await client.from('settings')
    .insert({ ...COSTS, hourly_rate: 12, menu_title: 'Menu' }).select('id').single();
  const ingredient = await client.from('ingredients')
    .insert({ name: 'Flour', price: 0.89, amount: 1, unit: 'kg' }).select('id').single();
  const cake = await client.from('cakes')
    .insert({ ...COSTS, name: 'Basque cheesecake', type: 'cheesecake', labour_hours: 2.5 }).select('id').single();
  const line = await client.from('cake_ingredients')
    .insert({ cake_id: cake.data?.id, ingredient_id: ingredient.data?.id, amount: 20, unit: 'g', position: 1 })
    .select('id').single();
  for (const { error } of [settings, ingredient, cake, line]) if (error) throw error;
  return {
    settings: settings.data!.id as string,
    ingredients: ingredient.data!.id as string,
    cakes: cake.data!.id as string,
    cake_ingredients: line.data!.id as string,
  };
}

/** Every row the account owns, read over the direct connection. */
export async function rowsOf(userId: string) {
  const rows: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    rows[table] = (await direct(`select * from public.${table} where user_id = $1 order by id`, [userId])).rows;
  }
  return rows;
}

export const TABLES = ['settings', 'ingredients', 'cakes', 'cake_ingredients'] as const;

/** A change to each table that reads no column, so only the change rules apply. */
export const CHANGES = {
  settings: 'update public.settings set box = 99',
  ingredients: "update public.ingredients set name = 'Changed'",
  cakes: "update public.cakes set name = 'Changed'",
};
