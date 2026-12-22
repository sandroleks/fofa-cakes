import { createClient } from '@supabase/supabase-js';
import { answering } from './answers';

// Both values are meant to be public. Row-level security protects the data.
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://zytmudmnehjlmmahmlkj.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_lx-BUowcR7xpB92xlUKDOg_yG_6lLn9';

/** supabase-js's own default, named here so that the app can read it without waiting. */
const SESSION_KEY = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;

export const supabase = createClient(url, key, {
  auth: { storageKey: SESSION_KEY },
  global: { fetch: answering() },
});

/** Whose session is stored on this device, read at once, expired or not. */
export function storedUserId(): string | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as { user?: { id?: unknown } } | null;
    return typeof session?.user?.id === 'string' ? session.user.id : null;
  } catch {
    return null;
  }
}

/** For signing out when the library can't finish: no usable session stays behind. */
export function dropStoredSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage refused: there is nothing stored.
  }
}

/**
 * After a failed refresh, supabase-js repeats the same answer for a minute. When
 * the connection is back it should try again at once. This reaches into the
 * library (pinned at 2.121.0); the offline browser test fails if it stops working.
 */
export function forgetRefreshFailure(): void {
  (supabase.auth as unknown as { lastRefreshFailure: unknown }).lastRefreshFailure = null;
}
