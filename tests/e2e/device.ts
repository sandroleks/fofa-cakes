// What the tests about connections and this device's storage share.
import type { Page } from '@playwright/test';
import { LEGACY_STORAGE_KEY } from '../../src/import/legacy';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS } from '../../src/domain/types';
import { createAccount, localApi } from '../helpers/accounts';
import { expect } from './session';

export const api = localApi();
export const EVERYTHING_THERE = `${api.url}/**`;

/** The database can't be reached, while the app itself still loads. */
export const cutOff = (page: Page) => page.route(EVERYTHING_THERE, (route) => route.abort());
export const reconnect = (page: Page) => page.unroute(EVERYTHING_THERE);

/** The old app left an ingredient on this phone, so moving is offered under the list too. */
export async function oldData(page: Page): Promise<void> {
  const data = { ingredients: [{ id: 'x', name: 'Salt', price: 1, amount: 1, unit: 'kg' }], recipes: [] };
  await page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [LEGACY_STORAGE_KEY, JSON.stringify(data)]);
}

/** Everything the app keeps on this device, as one text. */
export function onDevice(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const read = (name: string, store: string) => new Promise<string>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onupgradeneeded = () => open.result.createObjectStore(store);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const rows = open.result.transaction(store).objectStore(store);
        const keys = rows.getAllKeys();
        const values = rows.getAll();
        values.transaction!.oncomplete = () => {
          open.result.close();
          resolve(JSON.stringify([keys.result, values.result]));
        };
      };
    });
    return JSON.stringify({ ...localStorage })
      + await read('keyval-store', 'keyval') + await read('fofa-drafts', 'drafts')
      + await read('fofa-outbox', 'changes') + await read('fofa-typed', 'typed');
  });
}

/** Her cakes are on the device and the account is noted, so a later start can use them. */
export async function kept(page: Page, cake: string): Promise<void> {
  await expect.poll(async () => {
    const all = await onDevice(page);
    return all.includes('fofa-account') && all.includes('fofa-cache/') && all.includes(cake);
  }).toBe(true);
}

export function expireSession(page: Page, change: { refreshToken?: string } = {}): Promise<void> {
  return page.evaluate(({ refreshToken }) => {
    const key = Object.keys(localStorage).find((name) => name.endsWith('-auth-token'))!;
    const session = JSON.parse(localStorage.getItem(key)!);
    session.expires_at = Math.floor(Date.now() / 1000) - 3600;
    if (refreshToken) session.refresh_token = refreshToken;
    localStorage.setItem(key, JSON.stringify(session));
  }, change);
}

export function keepADraft(page: Page, accountId: string, name: string): Promise<void> {
  const cake = { ...newCake(name, DEFAULT_SETTINGS), name };
  return page.evaluate(({ accountId, cake }) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('fofa-drafts');
    open.onupgradeneeded = () => open.result.createObjectStore('drafts');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const write = open.result.transaction('drafts', 'readwrite');
      write.objectStore('drafts').put({ cake, changedAt: new Date().toISOString(), source: 'edit' }, `${accountId}/${cake.id}/edit`);
      write.oncomplete = () => { open.result.close(); resolve(); };
    };
  }), { accountId, cake });
}

/** A signed-in session of a brand-new account, as supabase-js stores it. */
export async function sessionFor(member: boolean): Promise<[string, string]> {
  let stored: [string, string] | undefined;
  await createAccount(api, { member }, {
    auth: {
      autoRefreshToken: false,
      storage: { getItem: () => null, setItem: (key, value) => { stored = [key, value]; }, removeItem: () => {} },
    },
  });
  return stored!;
}
