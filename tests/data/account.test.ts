import { AuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, expect, it, vi } from 'vitest';
import { forget, remember, whoIsHere } from '../../src/data/account';

const account = { id: 'u1', email: 'her@example.com' };
const session = { user: account } as unknown as Session;
const client = (answer: object) => ({ auth: { getSession: async () => answer } }) as unknown as SupabaseClient;
const noConnection = client({ data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) });
const signedOut = client({ data: { session: null }, error: null });

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});

it('uses a session when there is one', async () => {
  expect(await whoIsHere(noConnection, session)).toEqual({ kind: 'signed-in', account });
});
it('opens her saved data when there is no connection', async () => {
  remember(account);
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'offline', account });
});
it('asks to sign in when the session is really gone', async () => {
  remember(account);
  expect(await whoIsHere(signedOut, null)).toEqual({ kind: 'signed-out' });
});
it('shows nothing offline on a device that never loaded her data', async () => {
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'signed-out' });
  remember(account);
  forget();
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'signed-out' });
});
it('survives a damaged note on the device', async () => {
  localStorage.setItem('fofa-account', '{oops');
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'signed-out' });
});

it('forgets the remembered person when someone else signs in', async () => {
  remember({ id: 'other', email: 'someone@example.com' });
  expect(await whoIsHere(noConnection, session)).toEqual({ kind: 'signed-in', account });
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'signed-out' });
});
it('keeps the remembered person when the same one signs in', async () => {
  remember(account);
  await whoIsHere(noConnection, session);
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'offline', account });
});
it('takes the session that the second question returns', async () => {
  remember(account);
  const answered = client({ data: { session }, error: null });
  expect(await whoIsHere(answered, null)).toEqual({ kind: 'signed-in', account });
});
it('never throws when this phone refuses to keep the note', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('full'); },
    removeItem: () => { throw new Error('blocked'); },
  });
  expect(() => remember(account)).not.toThrow();
  expect(() => forget()).not.toThrow();
});
