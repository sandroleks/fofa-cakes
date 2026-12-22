// What the database tests and the browser tests both need. Local Supabase only.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import pg from 'pg';

export interface LocalApi {
  url: string;
  publicKey: string;
  adminKey: string;
  dbUrl: string;
}

const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];
const isLocal = (address: string) => URL.canParse(address) && LOCAL_HOSTS.includes(new URL(address).hostname);

/** Reads the address and keys of the local Supabase. Never the hosted one. */
export function localApi(): LocalApi {
  let output = '';
  try {
    output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: 'pipe' });
  } catch {
    // Not running: reported below.
  }
  const env = Object.fromEntries(
    [...output.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map((match) => [match[1], match[2]]),
  );
  const api = {
    url: env.API_URL ?? '', publicKey: env.ANON_KEY ?? '',
    adminKey: env.SERVICE_ROLE_KEY ?? '', dbUrl: env.DB_URL ?? '',
  };
  if (!isLocal(api.url) || !isLocal(api.dbUrl) || !api.publicKey || !api.adminKey) {
    throw new Error('Local Supabase is not running. Start it with: npx supabase start');
  }
  return api;
}

/** Runs work over the direct connection, where the access rules don't apply. */
export async function connect<T>(api: LocalApi, work: (db: pg.Client) => Promise<T>): Promise<T> {
  const db = new pg.Client({ connectionString: api.dbUrl });
  await db.connect();
  try {
    return await work(db);
  } finally {
    await db.end();
  }
}

/** A brand-new signed-in account. Only members may use Fofa. */
export async function createAccount(
  api: LocalApi,
  { member }: { member: boolean },
  options: SupabaseClientOptions<'public'> = { auth: { persistSession: false, autoRefreshToken: false } },
): Promise<{ client: SupabaseClient; id: string; email: string }> {
  const email = `${randomUUID()}@example.com`;
  const password = randomUUID();
  const admin = createClient(api.url, api.adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;

  if (member) {
    await connect(api, (db) => db.query('insert into private.members (email) values ($1)', [email]));
  }

  const client = createClient(api.url, api.publicKey, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return { client, id: signedIn.data.user.id, email };
}
