import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { inject } from 'vitest';

const api = inject('api');
const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** A brand-new signed-in account. Only members may use Fofa. */
export async function newAccount({ member }: { member: boolean }): Promise<SupabaseClient> {
  const email = `${randomUUID()}@example.com`;
  const password = randomUUID();
  const admin = createClient(api.url, api.adminKey, options);
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;

  if (member) {
    const db = new pg.Client({ connectionString: api.dbUrl });
    await db.connect();
    await db.query('insert into private.members (email) values ($1)', [email]);
    await db.end();
  }

  const client = createClient(api.url, api.publicKey, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return client;
}

export function anonymous(): SupabaseClient {
  return createClient(api.url, api.publicKey, options);
}
