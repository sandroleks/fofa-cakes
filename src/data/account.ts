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

/** Never throws: when this phone refuses storage, the offline copy is just not offered. */
export function remember(account: Account): void {
  try {
    localStorage.setItem(REMEMBERED, JSON.stringify(account));
  } catch {
    // Storage refused.
  }
}

/** Never throws: when storage is refused there is nothing to forget. */
export function forget(): void {
  try {
    localStorage.removeItem(REMEMBERED);
  } catch {
    // Storage refused.
  }
}

/** The account whose data this device may show, if any. */
export function remembered(): Account | null {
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
  if (session) {
    const account = { id: session.user.id, email: session.user.email ?? '' };
    // Another person on this device: the previous note goes before anything is shown.
    const known = remembered();
    if (known && known.id !== account.id) forget();
    return { kind: 'signed-in', account };
  }
  const account = remembered();
  if (!account) return { kind: 'signed-out' };
  const { data, error } = await client.auth.getSession();
  if (data.session) return whoIsHere(client, data.session);
  return error && isAuthRetryableFetchError(error) ? { kind: 'offline', account } : { kind: 'signed-out' };
}
