// Fofa on her phone: installing it, starting it without a connection, and moving to a new version.
// These tests run on real builds, an older and a newer one (server.ts), with the service worker that
// all the others block. Each has a site of its own, so it can release, lose files, or cut the connection.
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { request as ask } from 'node:http';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { inDatabase, killable } from './browser';
import { cutOff, kept, onDevice } from './device';
import type { Site } from './server';
import { expect, seed, test as base } from './session';

const CAKE = 'Basque cheesecake';
const READY = 'A new version of Fofa is ready.';
const BROKEN = 'Fofa couldn’t start. Check your connection and try again.';
const PORT = Number(process.env.E2E_PORT ?? 5174);

interface MySite {
  url: string;
  /** What the server does from now on. */
  set(state: Site): Promise<void>;
  /** What was asked for since the last `set`. */
  asked(): Promise<string[]>;
}

const test = base.extend<{ site: MySite }>({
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
test.use({ serviceWorkers: 'allow' });
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'phone', 'checked on the phone size');
});

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
const card = (page: Page, name = CAKE) => page.getByRole('main').getByRole('link', { name: new RegExp(name) });
const price = (page: Page) => page.getByLabel('What will you charge?');
const ready = (page: Page) => page.getByText(READY);
/** Which files of the newer version are running. */
const isNew = (page: Page) => page.evaluate(() => 'fofaNext' in window);

/** Nothing sticks out sideways, and axe finds nothing. */
async function checkPage(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

/** The copies of the app on this phone that are whole. */
const copies = (page: Page) => page.evaluate(async () => {
  const names = (await caches.keys()).filter((name) => name.startsWith('fofa-app-'));
  const whole = await Promise.all(names.map(async (name) => Boolean(await (await caches.open(name)).match('/__whole'))));
  return names.filter((_, index) => whole[index]);
});

/** Opens Fofa once, until the copy for starting without a connection is there. */
async function visit(page: Page, client: SupabaseClient, site: MySite, path = '/') {
  await seed(client, 'sample');
  await page.goto(site.url + path);
  await kept(page, CAKE);
  await copied(page);
}
async function copied(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated');
  expect(await copies(page)).toHaveLength(1);
}

/** She comes back to Fofa after a while, and it looks for a new version. */
const look = (page: Page) => page.evaluate(async () => { await (await navigator.serviceWorker.ready).update().catch(() => {}); });
/** The newer version is out, and waits on her phone. */
async function release(page: Page, site: MySite) {
  await site.set({ next: true });
  await look(page);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state)).toBe('installed');
}

async function addCakes(client: SupabaseClient, names: string[], more: Record<string, unknown> = {}) {
  const { error } = await client.from('cakes').insert(names.map((name, index) => ({
    name, type: 'cake', box: 1.5, energy: 0.8, delivery: 0, labour_hours: 2, markup: 60, on_menu: false,
    weight_label: '', description: '', my_price: 30 + index, position: index + 10, ...more,
  })));
  if (error) throw error;
}
const idOf = async (client: SupabaseClient, name = CAKE) =>
  (await client.from('cakes').select('id').eq('name', name).single<{ id: string }>()).data!.id;
const priceOf = async (client: SupabaseClient, name = CAKE) =>
  (await client.from('cakes').select('my_price').eq('name', name).single<{ my_price: number | null }>()).data!.my_price;

test.describe('without a connection', () => {
  test('after one visit everything opens, by its address too, and nothing is asked of the server', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    const id = await idOf(client);
    await site.set({});
    await context.setOffline(true);
    for (const [path, title, text] of [
      ['/', 'Cakes', CAKE], ['/pantry', 'Pantry', 'White sugar 1 kg'], ['/menu', 'Menu', CAKE],
      ['/settings', 'Settings', 'Your usual costs'], ['/settings/deleted', 'Recently deleted', ''], [`/cakes/${id}`, CAKE, '64,89 €'],
    ] as const) {
      await page.goto(site.url + path);
      await expect(heading(page, title)).toBeVisible();
      await expect(page.getByRole('main')).toContainText(text);
      await page.reload();
      await expect(heading(page, title)).toBeVisible();
    }
    expect((await site.asked()).filter((path) => path !== '/sw.js')).toEqual([]);

    // From the icon.
    await page.close();
    const again = await context.newPage();
    await again.goto(site.url);
    await expect(card(again)).toBeVisible();
    await card(again).tap();
    await expect(price(again)).toBeVisible();
    await expect(again.getByText('You’re offline', { exact: true })).toBeVisible();
  });

  test('an unfinished recipe opens, and she types on', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await page.goto(`${site.url}/cakes/new`);
    await page.getByLabel('Name').fill('Lemon');
    await expect.poll(() => onDevice(page)).toContain('Lemon');
    await page.close();
    await context.setOffline(true);
    const again = await context.newPage();
    await again.goto(`${site.url}/cakes/new`);
    await button(again, 'Continue').tap();
    await expect(again.getByLabel('Name')).toHaveValue('Lemon');
    await again.getByLabel('Name').fill('Lemon cake');
    await expect.poll(() => onDevice(again)).toContain('Lemon cake');
  });

  test('a poster and a ticket look just as they do online, in all her letters', async ({ her: { page, client }, site, context }) => {
    await seed(client, 'sample');
    await addCakes(client, ['Медовик київський', 'Čokoládový dort', 'Pão de ló'], { on_menu: true, weight_label: '1,4 kg', description: 'Свіжий і легкий, à moda.' });
    const pictures = async (on: Page) => {
      const seen: string[] = [];
      const shown = async () => {
        const picture = on.getByRole('dialog').getByRole('img').first();
        await expect(picture).toBeVisible();
        seen.push(await picture.evaluate(async (image: HTMLImageElement) => {
          const sum = await crypto.subtle.digest('SHA-256', await (await fetch(image.src)).arrayBuffer());
          return `${image.naturalWidth} ${btoa(String.fromCharCode(...new Uint8Array(sum)))}`;
        }));
      };
      await on.goto(`${site.url}/menu`);
      await on.getByRole('button', { name: /^Make/ }).tap();
      await shown();
      await on.goto(`${site.url}/cakes/${await idOf(client, 'Медовик київський')}`);
      await button(on, 'Ticket').tap();
      await shown();
      return seen;
    };
    // On this phone Fofa has never drawn one.
    await page.goto(site.url);
    await kept(page, CAKE);
    await copied(page);
    await context.setOffline(true);
    const offline = await pictures(page);
    await context.setOffline(false);
    await page.evaluate(async () => {
      for (const one of await navigator.serviceWorker.getRegistrations()) await one.unregister();
      for (const name of await caches.keys()) await caches.delete(name);
    });
    expect(offline).toEqual(await pictures(page));
  });

  test('the signal goes right after the first look: a poster still works', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await context.setOffline(true);
    await tab(page, 'Menu').tap();
    await page.getByRole('button', { name: /^Make/ }).tap();
    await expect(page.getByRole('dialog').getByRole('img').first()).toBeVisible();
  });

  test('the copy holds only Fofa’s own files, and at most 1.5 MB', async ({ her: { page, client, account }, site }) => {
    await visit(page, client, site);
    // All over the app, with a save, so that anything that could be kept has had the chance.
    await card(page).tap();
    await price(page).fill('48');
    await price(page).press('Enter');
    await expect(page.getByText('Price saved')).toBeVisible();
    for (const path of ['/pantry', '/menu', '/settings', '/?code=secret-code', '/#access_token=secret-token']) await page.goto(site.url + path);
    const all = await page.evaluate(async () => {
      const found: { address: string; type: string; size: number; text: string }[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const { url } of await cache.keys()) {
          const answer = (await cache.match(url))!;
          const body = await answer.arrayBuffer();
          found.push({ address: url, type: answer.headers.get('content-type') ?? '', size: body.byteLength, text: new TextDecoder().decode(body) });
        }
      }
      return found;
    });
    const token = await page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([key]) => key.endsWith('-auth-token'))![1]).access_token as string);
    expect(all.length).toBeGreaterThan(30);
    for (const { address, text } of all) {
      expect(address.slice(site.url.length)).toMatch(/^\/(index\.html|manifest\.webmanifest|assets\/[\w-]+\.(js|css|png|svg|woff2)|__whole|__used)$/);
      for (const secret of [account.email, account.id, token, CAKE, 'secret-']) expect(text, address).not.toContain(secret);
    }
    const size = all.reduce((sum, one) => sum + one.size, 0);
    console.log(`offline copy: ${all.length} files, ${Math.round(size / 1024)} KB`);
    expect(size).toBeLessThan(1.5 * 1024 * 1024);
  });
});

test.describe('a new version', () => {
  test('is offered in a quiet line, never comes by itself, and leaves her where she was', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await addCakes(client, Array.from({ length: 30 }, (_, index) => `Honey cake ${index + 1}`));
    await visit(page, client, site);
    await button(page, 'Cakes').tap();
    await page.evaluate(() => { Object.assign(window, { sameVisit: true }); window.scrollTo(0, 1500); });
    await release(page, site);
    await expect(ready(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => 'sameVisit' in window)).toBe(true);
    expect(await isNew(page)).toBe(false);
    await checkPage(page);
    const top = await page.evaluate(() => window.scrollY);

    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    await expect(ready(page)).toHaveCount(0);
    await expect(button(page, 'Cakes')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top);
    await expect(card(page, 'Honey cake 1\\b')).toHaveCount(1);
  });

  test('is only offered on a list, and not while she is in a field', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await addCakes(client, Array.from({ length: 9 }, (_, index) => `Honey cake ${index + 1}`));
    await visit(page, client, site);
    await release(page, site);
    await expect(ready(page)).toBeVisible();
    await page.getByLabel('Find a cake').tap();
    await expect(ready(page)).toHaveCount(0);
    await card(page).tap();
    await expect(price(page)).toBeVisible();
    await expect(page.getByText(/new version/)).toHaveCount(0);
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await expect(heading(page, 'Edit recipe')).toBeVisible();
    await expect(page.getByText(/new version/)).toHaveCount(0);
    await page.goBack();
    await page.goBack();
    await expect(ready(page)).toBeVisible();
    // Closed, it stays away for this visit.
    await page.getByRole('status').filter({ hasText: READY }).getByRole('button', { name: 'Close' }).tap();
    await expect(ready(page)).toHaveCount(0);
    await tab(page, 'Pantry').tap();
    await expect(heading(page, 'Pantry')).toBeVisible();
    await expect(ready(page)).toHaveCount(0);
  });

  test('comes by itself at the next start from closed', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await release(page, site);
    await page.close();
    await context.setOffline(true);
    const again = await context.newPage();
    await again.goto(site.url);
    await expect(card(again)).toBeVisible();
    expect(await isNew(again)).toBe(true);
    await expect(ready(again)).toHaveCount(0);
  });

  test('is looked for again when she comes back to Fofa after a while', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await site.set({ next: true });
    const back = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
    await back();
    await page.waitForTimeout(500);
    expect(await site.asked()).not.toContain('/sw.js');
    await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 31 * 60 * 1000; });
    await back();
    await expect(ready(page)).toBeVisible();
  });

  test('in another tab doesn’t disturb this one, which still finds all its parts', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await page.goto(`${site.url}/cakes/new`);
    await page.getByLabel('Name').fill('Lemon');
    const files = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0]!)).keys())
      .map(({ url }) => new URL(url).pathname).filter((path) => path.startsWith('/assets/')));
    const other = await context.newPage();
    await other.goto(site.url);
    await release(other, site);
    await button(other, 'Update').tap();
    await expect.poll(() => isNew(other).catch(() => false)).toBe(true);

    await page.getByLabel('Name').pressSequentially(' cake');
    await page.waitForTimeout(1000);
    await expect(page.getByLabel('Name')).toHaveValue('Lemon cake');
    expect(await isNew(page)).toBe(false);
    // Whatever it hasn't loaded yet is still on the phone, though the server no longer has it.
    await site.set({ next: true, missing: '^/assets/' });
    expect(await page.evaluate(async (all) => {
      const answers = await Promise.all(all.map((path) => fetch(path).then(({ ok }) => ok, () => false)));
      return all.filter((_, index) => !answers[index]);
    }, files)).toEqual([]);
    await button(page, 'Cancel').tap();
    // Not while her recipe can still be brought back.
    await expect(button(page, 'Undo')).toBeVisible();
    await expect(ready(page)).toHaveCount(0);
    await expect(ready(page)).toBeVisible({ timeout: 15_000 });
    await expect(button(page, 'Undo')).toHaveCount(0);
    await tab(page, 'Menu').tap();
    await page.getByRole('button', { name: /^Make/ }).tap();
    await expect(page.getByRole('dialog').getByRole('img').first()).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).tap();
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    await expect(heading(page, 'Menu')).toBeVisible();
  });

  test('keeps what waits to be saved, an unfinished recipe and a half-typed price', async ({ her: { page, client }, site, context }) => {
    await seed(client, 'sample');
    await addCakes(client, ['Napoleon', 'Tiramisu']);
    await visit(page, client, site);
    await page.goto(`${site.url}/cakes/new`);
    await page.getByLabel('Name').fill('Lemon cake');
    await page.goto(`${site.url}/cakes/${await idOf(client, 'Tiramisu')}`);
    await price(page).tap();
    await page.keyboard.type('7');
    await page.waitForTimeout(100);
    // Closed in the middle of it.
    await page.close();
    const again = await context.newPage();
    await again.goto(site.url);
    await expect(again.getByRole('dialog')).toContainText('You were typing 7,00 € for Tiramisu.');
    await again.getByRole('dialog').getByRole('button', { name: 'Close' }).tap();
    await release(again, site);
    await expect(ready(again)).toBeVisible();
    // Something on its way: it isn't cut off.
    await again.route('**/rest/v1/rpc/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue().catch(() => {});
    });
    await tab(again, 'Menu').tap();
    await again.getByRole('switch', { name: 'Napoleon on the menu' }).tap();
    await button(again, 'Update').tap();
    await expect.poll(() => isNew(again).catch(() => false), { timeout: 10_000 }).toBe(true);
    expect((await client.from('cakes').select('on_menu').eq('name', 'Napoleon').single()).data!.on_menu).toBe(true);
    await expect(heading(again, 'Menu')).toBeVisible();
    await expect(again.getByRole('dialog')).toContainText('You were typing 7,00 € for Tiramisu.');
    await again.getByRole('dialog').getByRole('button', { name: 'Close' }).tap();
    await tab(again, 'Cakes').tap();
    await expect(again.getByRole('main').getByRole('listitem').filter({ hasText: 'Lemon cake' })).toContainText('Unsaved changes');
    expect(await priceOf(client, 'Tiramisu')).toBe(31);
  });

  for (const how of ['waited when the phone died', 'was wanted, and the phone died right after “Update”'] as const) {
    test(`that ${how}: everything of hers is there`, async ({ her: { page, client }, site }, info) => {
      test.slow();
      await seed(client, 'sample');
      await addCakes(client, ['Napoleon', 'Tiramisu']);
      await page.goto(site.url);
      await kept(page, CAKE);
      const start = await killable(page, info.outputPath('browser'));
      const first = await start();
      try {
        const { page: own } = first;
        await own.goto(site.url);
        await kept(own, CAKE);
        await copied(own);
        await release(own, site);
        await own.goto(`${site.url}/cakes/new`);
        await own.getByLabel('Name').fill('Lemon cake');
        await expect.poll(() => inDatabase(own, 'fofa-drafts', 'drafts')).toContain('Lemon cake');
        if (how.startsWith('waited')) {
          // A price that waits for the connection, and one that isn't finished.
          await own.goto(`${site.url}/cakes/${await idOf(client, 'Napoleon')}`);
          await expect(price(own)).toBeVisible();
          await cutOff(own);
          await price(own).fill('55');
          await price(own).press('Enter');
          await expect.poll(() => inDatabase(own, 'fofa-outbox', 'changes')).toContain('"myPrice":55');
          await button(own, 'Back').click();
          await card(own, 'Tiramisu').click();
          await price(own).click();
          await own.keyboard.type('7');
          await expect.poll(() => inDatabase(own, 'fofa-typed', 'typed')).toContain('"price":7');
        } else {
          await own.goto(site.url);
          await button(own, 'Update').click({ noWaitAfter: true });
        }
      } finally {
        await first.kill();
      }
      const second = await start();
      try {
        const { page: own } = second;
        await own.goto(site.url);
        await expect(own.getByRole('main').getByRole('listitem').filter({ hasText: 'Lemon cake' })).toContainText('Unsaved changes');
        expect(await isNew(own)).toBe(true);
        if (how.startsWith('waited')) {
          await expect(own.getByRole('dialog')).toContainText('You were typing 7,00 € for Tiramisu.');
          await expect.poll(() => priceOf(client, 'Napoleon')).toBe(55);
          expect(await priceOf(client, 'Tiramisu')).toBe(31);
        }
      } finally {
        await second.kill();
      }
    });
  }
});

test.describe('when something breaks', () => {
  for (const [what, trouble] of [
    ['the connection is lost in the middle of loading an update', { cut: '/assets/Pantry.*js' }],
    ['a file of the new version is missing', { missing: '/assets/Menu.*js' }],
    ['the server answers with a page instead of a file', { wrong: '/assets/EditCake.*js' }],
  ] as const) {
    test(`${what}: she keeps the version she has, and gets the new one later`, async ({ her: { page, client }, site, context }) => {
      await visit(page, client, site);
      const before = await copies(page);
      await site.set({ next: true, ...trouble });
      await look(page);
      await page.waitForTimeout(1500);
      await expect(ready(page)).toHaveCount(0);
      expect(await page.evaluate(() => caches.keys())).toEqual(before);
      await context.setOffline(true);
      await page.reload();
      await expect(card(page)).toBeVisible();
      expect(await isNew(page)).toBe(false);

      await context.setOffline(false);
      await release(page, site);
      await button(page, 'Update').tap();
      await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    });
  }

  test('a phone without room: Fofa works from the network, and an update leaves the old one whole', async ({ her: { page, client }, site, context }) => {
    await seed(client, 'sample');
    const phone = await context.newCDPSession(page);
    const room = (quotaSize: number) => phone.send('Storage.overrideQuotaForOrigin', { origin: site.url, quotaSize });
    await page.goto(site.url);
    await room(300_000);
    await page.reload();
    await expect(card(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await copies(page)).toEqual([]);
    await page.reload();
    await expect(card(page)).toBeVisible();

    // Enough for the copy, but then too little would be left for what she types.
    await room(6 * 1024 * 1024);
    await page.reload();
    await expect(card(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await copies(page)).toEqual([]);

    await room(100 * 1024 * 1024);
    await page.reload();
    await copied(page);
    const before = await copies(page);
    const { usage } = await page.evaluate(() => navigator.storage.estimate());
    await room(usage! + 400_000);
    await site.set({ next: true });
    await look(page);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => caches.keys())).toEqual(before);
    await context.setOffline(true);
    await page.reload();
    await expect(card(page)).toBeVisible();
  });

  test('a release that comes out in the middle of loading never mixes two versions', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ missing: '/sw\\.js$' });
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await page.waitForTimeout(1000);
    await site.set({ nextPage: true });
    const end = () => page.evaluate(async () => {
      const { installing } = await navigator.serviceWorker.register('/sw.js');
      return new Promise((resolve) => { installing!.onstatechange = () => resolve(installing!.state); });
    });
    expect(await end()).toBe('redundant');
    expect(await page.evaluate(() => caches.keys())).toEqual([]);
    await site.set({});
    expect(await end()).toBe('installed');
  });

  test('a file that went missing from the copy comes from the network, and is there again', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    const lose = () => page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]!);
      for (const { url } of await cache.keys()) if (/index-.*js/.test(url)) await cache.delete(url);
    });
    await lose();
    await page.reload();
    await expect(card(page)).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await expect(card(page)).toBeVisible();

    // Without a connection it says so, and what she has is safe.
    await lose();
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await expect(page.getByRole('alert')).toContainText(BROKEN);
    await button(page, 'Try again').tap();
    await expect(page.getByRole('alert')).toContainText(BROKEN);
    expect(await onDevice(page)).toContain(CAKE);
    await context.setOffline(false);
    await button(page, 'Try again').tap();
    await expect(card(page)).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
  });

  test('a copy whose files are gone everywhere: the newest version starts from the network', async ({ her: { page, client }, site }) => {
    await visit(page, client, site, '/pantry');
    await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]!);
      for (const { url } of await cache.keys()) if (/\.(js|css)$/.test(url)) await cache.delete(url);
    });
    await site.set({ next: true });
    await page.reload();
    await expect(heading(page, 'Pantry')).toBeVisible();
    await expect(page.getByRole('main')).toContainText('White sugar 1 kg');
    expect(await isNew(page)).toBe(true);
  });

  test('a first start on a bad connection says what to do, and then works', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ cut: '/assets/index.*js' });
    await page.goto(site.url);
    await expect(page.getByRole('alert')).toContainText(BROKEN);
    await checkPage(page);
    await site.set({});
    await button(page, 'Try again').tap();
    await expect(card(page)).toBeVisible();
  });

  test('a version that fails at once doesn’t leave an empty page', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await page.route('**/assets/index-*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("broken")' }));
    await page.goto(site.url);
    await expect(page.getByRole('alert')).toContainText(BROKEN, { timeout: 10_000 });
    await page.unroute('**/assets/index-*.js');
    await button(page, 'Try again').tap();
    await expect(card(page)).toBeVisible();
  });

  test('a page from before a release, without a copy, asks her to try again and finds the new one', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    // The worker can't be loaded, and neither can the pantry.
    await site.set({ missing: '/sw\\.js$|/assets/Pantry' });
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await tab(page, 'Pantry').tap();
    await expect(heading(page, 'Pantry')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Couldn’t open this page. Check your connection and try again.');
    await site.set({ next: true });
    await button(page, 'Try again').tap();
    await expect(page.getByRole('main')).toContainText('White sugar 1 kg');
    expect(await isNew(page)).toBe(true);
  });

  test('a part that is still coming shows the screen’s own header, never nothing', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await page.evaluate(async () => {
      for (const one of await navigator.serviceWorker.getRegistrations()) await one.unregister();
      for (const name of await caches.keys()) await caches.delete(name);
    });
    await site.set({ silent: '/assets/(Cake|EditCake|Pantry|Menu|Settings|Deleted)-.*js' });
    const id = await idOf(client);
    // A fresh browser store, so that every file has to come from the server.
    await (await page.context().newCDPSession(page)).send('Network.clearBrowserCache');
    for (const [path, title] of [
      ['/pantry', 'Pantry'], ['/menu', 'Menu'], ['/settings', 'Settings'], ['/settings/deleted', 'Recently deleted'],
      ['/cakes/new', 'New cake'], [`/cakes/${id}/edit`, 'Edit recipe'], [`/cakes/${id}`, CAKE],
    ] as const) {
      await page.goto(site.url + path, { waitUntil: 'commit' });
      await expect(heading(page, title)).toBeVisible();
    }
  });
});

test.describe('installing', () => {
  test('Settings offers it only while the phone does', async ({ her: { page }, site }) => {
    await page.goto(`${site.url}/settings`);
    await expect(page.getByText('Your usual costs')).toBeVisible();
    await expect(page.getByText('Put Fofa on your home screen')).toHaveCount(0);
    const offer = () => page.evaluate(() => {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: () => { Object.assign(window, { asked: true }); return Promise.resolve({ outcome: 'accepted' }); },
      });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    // Chrome's own offer isn't held back.
    expect(await offer()).toBe(false);
    await expect(page.getByText('Put Fofa on your home screen')).toBeVisible();
    await checkPage(page);
    await button(page, 'Install').tap();
    expect(await page.evaluate(() => 'asked' in window)).toBe(true);
    await expect(page.getByText('Put Fofa on your home screen')).toHaveCount(0);

    await offer();
    await expect(page.getByText('Put Fofa on your home screen')).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(page.getByText('Put Fofa on your home screen')).toHaveCount(0);
  });

  test('the phone finds the name, the colours and the icons', async ({ page, site, context }) => {
    await page.goto(site.url);
    const phone = await context.newCDPSession(page);
    const { data, errors } = await phone.send('Page.getAppManifest');
    expect(errors).toEqual([]);
    const manifest = JSON.parse(data!);
    expect(manifest).toMatchObject({
      name: 'Fofa', short_name: 'Fofa', id: '/', start_url: '/', scope: '/', display: 'standalone',
      background_color: '#ffe6ec', theme_color: '#ffe6ec',
    });
    expect((await phone.send('Page.getInstallabilityErrors')).installabilityErrors
      .filter(({ errorId }) => errorId !== 'in-incognito')).toEqual([]);
    for (const { src, sizes } of [...manifest.icons, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
      const size = await page.evaluate(async (from) => {
        const image = new Image();
        image.src = from;
        await image.decode();
        return `${image.naturalWidth}x${image.naturalHeight}`;
      }, src);
      expect(size).toBe(sizes);
    }
    await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#ffe6ec');
  });

  test('every file has its type, and only the ones with a sum in their name are kept for long', async ({ page, site }) => {
    const head = async (path: string) => {
      const answer = await page.request.get(site.url.replace(/\/\/[^:]+/, '//localhost') + path);
      return { status: answer.status(), type: answer.headers()['content-type']?.split(';')[0], keep: answer.headers()['cache-control'] };
    };
    const SHORT = 'public, max-age=0, must-revalidate';
    for (const path of ['/', '/index.html', '/pantry', '/cakes/new']) expect(await head(path)).toEqual({ status: 200, type: 'text/html', keep: SHORT });
    expect(await head('/sw.js')).toEqual({ status: 200, type: 'application/javascript', keep: SHORT });
    expect(await head('/manifest.webmanifest')).toEqual({ status: 200, type: 'application/manifest+json', keep: SHORT });
    expect(await head('/icon-192.png')).toEqual({ status: 200, type: 'image/png', keep: SHORT });
    const script = /\/assets\/index-[\w-]+\.js/.exec(await (await page.request.get(`http://localhost:${PORT}/`)).text())![0];
    expect(await head(script)).toEqual({ status: 200, type: 'application/javascript', keep: 'public, max-age=31536000, immutable' });
    // Never a page in the place of a file: it would be taken for the file.
    expect(await head('/assets/index-gone.js')).toMatchObject({ status: 404, type: 'text/plain' });
  });

  test('nothing of the old app is served, and what it kept on the phone stays', async ({ her: { page }, site }) => {
    const folder = `node_modules/.fofa-e2e-${PORT}`;
    const files = readdirSync(folder, { recursive: true }).map(String).filter((name) => statSync(`${folder}/${name}`).isFile());
    expect(files.filter((name) => /legacy|store\.js|fofa-(seal|heart)/.test(name))).toEqual([]);
    expect(files.filter((name) => name.endsWith('.html'))).toEqual(['index.html']);
    expect(readFileSync(`${folder}/index.html`, 'utf8')).not.toContain('fofa-cost');

    await page.addInitScript(() => localStorage.setItem('fofa-cost-v1', '{"recipes":["hers"]}'));
    await page.goto(site.url);
    await copied(page);
    expect(await page.evaluate(() => localStorage.getItem('fofa-cost-v1'))).toBe('{"recipes":["hers"]}');
  });
});
