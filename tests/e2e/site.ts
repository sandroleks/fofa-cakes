// What the tests of installing, updating and rescuing share. Each test has a site of its own (server.ts),
// so that it can release a new version, lose files, or cut the connection.
import AxeBuilder from '@axe-core/playwright';
import { request as ask } from 'node:http';
import type { BrowserContext, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { kept } from './device';
import type { Site } from './server';
import { expect, seed, test as base } from './session';

export { expect };
export const CAKE = 'Basque cheesecake';
export const READY = 'A new version of Fofa is ready.';
export const BROKEN = 'Fofa couldn’t start. Check your connection and try again.';
export const PORT = Number(process.env.E2E_PORT ?? 5174);

export interface MySite {
  url: string;
  /** What the server does from now on. */
  set(state: Site): Promise<void>;
  /** What was asked for since the last `set`. */
  asked(): Promise<string[]>;
}

/** Every page that opens from now on has been touched as soon as it is there. */
export const touchedAtOnce = (where: BrowserContext | Page) => where.addInitScript(() =>
  document.addEventListener('DOMContentLoaded', () => window.dispatchEvent(new PointerEvent('pointerdown'))));

export const test = base.extend<{ site: MySite; untouched: boolean }>({
  /** Otherwise every page has been touched as soon as it is there: then a new version is only offered. */
  untouched: [false, { option: true }],
  context: async ({ context, untouched }, use) => {
    if (!untouched) await touchedAtOnce(context);
    await use(context);
  },

  site: async ({}, use, info) => {
    const host = `t${info.testId.replace(/\W/g, '')}-${info.repeatEachIndex}-${info.retry}.localhost:${PORT}`;
    // Asked by number, because this computer itself doesn't know such names.
    const send = (method: string, body = '') => new Promise<string[]>((resolve, reject) => {
      const sent = ask({ host: '127.0.0.1', port: PORT, path: '/__site', method, headers: { host } }, (answer) => {
        let text = '';
        answer.on('data', (part) => { text += part; }).on('end', () => resolve(JSON.parse(text)));
      }).on('error', reject);
      sent.end(body);
    });
    await use({
      url: `http://${host}`,
      set: async (state) => { await send('POST', JSON.stringify(state)); },
      asked: () => send('GET'),
    });
  },
});
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
export const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
export const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
export const card = (page: Page, name = CAKE) => page.getByRole('main').getByRole('link', { name: new RegExp(name) });
export const price = (page: Page) => page.getByLabel('What will you charge?');
export const ready = (page: Page) => page.getByText(READY);
/** Which files of the newer version are running. */
export const isNew = (page: Page) => page.evaluate(() => 'fofaNext' in window);

/** Nothing sticks out sideways, and axe finds nothing. */
export async function checkPage(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

/** The copies of the app on this phone that are whole. */
export const copies = (page: Page) => page.evaluate(async () => {
  const names = (await caches.keys()).filter((name) => name.startsWith('fofa-app-'));
  const whole = await Promise.all(names.map(async (name) => Boolean(await caches.match('/__whole', { cacheName: name }))));
  return names.filter((_, index) => whole[index]);
});

/** Opens Fofa once, until the copy for starting without a connection is there. */
export async function visit(page: Page, client: SupabaseClient, site: MySite, path = '/') {
  await seed(client, 'sample');
  await page.goto(site.url + path);
  await kept(page, CAKE);
  await copied(page);
}
export async function copied(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 15_000 }).toBe('activated');
  await expect.poll(() => copies(page)).toHaveLength(1);
}

/** She comes back to Fofa after a while, and it looks for a new version. */
export const look = (page: Page) => page.evaluate(async () => { await (await navigator.serviceWorker.ready).update().catch(() => {}); });
/** A later version is out, and waits on her phone. */
export async function release(page: Page, site: MySite, name = 'next') {
  await site.set({ release: name });
  await look(page);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state)).toBe('installed');
}

export async function addCakes(client: SupabaseClient, names: string[], more: Record<string, unknown> = {}) {
  const { error } = await client.from('cakes').insert(names.map((name, index) => ({
    name, type: 'cake', box: 1.5, energy: 0.8, delivery: 0, labour_hours: 2, markup: 60, on_menu: false,
    weight_label: '', description: '', my_price: 30 + index, position: index + 10, ...more,
  })));
  if (error) throw error;
}
export const idOf = async (client: SupabaseClient, name = CAKE) =>
  (await client.from('cakes').select('id').eq('name', name).single<{ id: string }>()).data!.id;
export const priceOf = async (client: SupabaseClient, name = CAKE) =>
  (await client.from('cakes').select('my_price').eq('name', name).single<{ my_price: number | null }>()).data!.my_price;


/** She goes to another app, or comes back: as far as a page can tell. */
export const goes = (page: Page, where: 'away' | 'back') => page.evaluate((state) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
}, where === 'away' ? 'hidden' : 'visible');
export const touch = (page: Page) => page.evaluate(() => { window.dispatchEvent(new PointerEvent('pointerdown')); });
