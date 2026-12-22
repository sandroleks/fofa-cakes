import { isAuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js';

export interface Account {
  id: string;
  email: string;
}

export type Who =
  | { kind: 'signed-in'; account: Account }
  /** No connection, but this device already holds her data. Read only. */
  | { kind: 'offline'; account: Account }
  | { kind: 'signed-out' };

const REMEMBERED = 'fofa-account';

export function remember(account: Account): void {
  localStorage.setItem(REMEMBERED, JSON.stringify(account));
}

export function forget(): void {
  localStorage.removeItem(REMEMBERED);
}

function remembered(): Account | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(REMEMBERED) ?? 'null');
    return typeof value === 'object' && value !== null && 'id' in value && 'email' in value
      ? { id: String(value.id), email: String(value.email) }
      : null;
  } catch {
    return null;
  }
}

/**
 * Without a connection, supabase-js reports an expired session as no session at
 * all. Asking again returns the reason, so she sees her cakes, not a sign-in page.
 */
export async function whoIsHere(client: SupabaseClient, session: Session | null): Promise<Who> {
  if (session) return { kind: 'signed-in', account: { id: session.user.id, email: session.user.email ?? '' } };
  const account = remembered();
  if (!account) return { kind: 'signed-out' };
  const { data, error } = await client.auth.getSession();
  if (data.session) return whoIsHere(client, data.session);
  return error && isAuthRetryableFetchError(error) ? { kind: 'offline', account } : { kind: 'signed-out' };
}
