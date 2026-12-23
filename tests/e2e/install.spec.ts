// Fofa on her phone: installing it, starting it without a connection, and moving to a new version.
// These tests run on real builds with the service worker that all the others block. What goes wrong
// for good is in rescue.spec.ts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { inDatabase, killable } from './browser';
import { cutOff, kept, onDevice } from './device';
import { needsChromium, seed, sessionOf } from './session';
import {
  addCakes, BROKEN, button, CAKE, card, checkPage, copied, copies, expect, goes, heading, idOf, isNew, look, PORT, price, priceOf, ready, READY, release, tab, test, touch, touchedAtOnce, visit, type MySite,
} from './site';

test.use({ serviceWorkers: 'allow' });
test.beforeEach(({}, info) => {
  test.skip(!['phone', 'iphone'].includes(info.project.name), 'checked on the phone size');
});

test.describe('without a connection', () => {
  test('after one visit everything opens, by its address too, and nothing is asked of the server', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    const id = await idOf(client);
    // First cut, then counted: on a first visit in Safari the fonts for the posters may still be coming.
    await context.setOffline(true);
    await site.set({});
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
    // Two files Fofa asks for on purpose, whatever it has kept: whether there is a newer version, and whether
    // this one is too old to save. Such a question may still be on its way while the connection is cut.
    const always = ['/sw.js', '/oldest.json'];
    expect((await site.asked()).filter((path) => !always.includes(path))).toEqual([]);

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
    await page.getByLabel('Cake', { exact: true }).fill('Lemon');
    await expect.poll(() => onDevice(page)).toContain('Lemon');
    await page.close();
    await context.setOffline(true);
    const again = await context.newPage();
    await again.goto(`${site.url}/cakes/new`);
    await button(again, 'Continue').tap();
    await expect(again.getByLabel('Cake', { exact: true })).toHaveValue('Lemon');
    await again.getByLabel('Cake', { exact: true }).fill('Lemon cake');
    await expect.poll(() => onDevice(again)).toContain('Lemon cake');
  });

  test('a poster and a ticket look just as they do online, in all her letters', async ({ her: { page, client }, site, context, browser }, info) => {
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
    // Another phone, with a connection and without a copy.
    const online = await browser.newContext({ ...info.project.use, serviceWorkers: 'block' });
    const other = await online.newPage();
    await context.setOffline(false);
    await other.addInitScript(([key, value]) => localStorage.setItem(key, value), await sessionOf(page, site.url));
    expect(offline).toEqual(await pictures(other));
    await online.close();
  });

  test('the signal goes right after the first look: a poster still works', async ({ her: { page, client }, site, context }, info) => {
    await visit(page, client, site);
    // In Safari they are loaded right after the copy is made.
    if (info.project.name === 'iphone') {
      await expect.poll(() => page.evaluate(() => [...document.fonts].filter(({ family, status }) => family.includes('Plex') && status === 'loaded').length)).toBe(9);
    }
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
          const answer = await cache.match(url);
          if (!answer) continue; // the note about this start, which has gone meanwhile
          const body = await answer.arrayBuffer();
          found.push({ address: url, type: answer.headers.get('content-type') ?? '', size: body.byteLength, text: new TextDecoder().decode(body) });
        }
      }
      return found;
    });
    const token = await page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([key]) => key.endsWith('-auth-token'))![1]).access_token as string);
    expect(all.length).toBeGreaterThan(30);
    for (const { address, text } of all) {
      expect(address.slice(site.url.length)).toMatch(/^\/(index\.html|assets\/[\w-]+\.(js|css|png|svg|woff2)|__whole|__used|__tried)$/);
      for (const secret of [account.email, account.id, token, CAKE, 'secret-']) expect(text, address).not.toContain(secret);
    }
    const size = all.reduce((sum, one) => sum + one.size, 0);
    console.log(`offline copy: ${all.length} files, ${Math.round(size / 1024)} KB`);
    expect(size).toBeLessThan(1.5 * 1024 * 1024);
  });
});

test.describe('the first moments', () => {
  /** Notes in every frame what is at the top, until her cakes are there. */
  const watch = (page: Page) => page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const box = (element: Element | null) => {
      if (!element) return '';
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height].map(Math.round).join(' ');
    };
    /** The colour that is painted at the top, in the middle of the edge. */
    const top = () => {
      for (const element of document.elementsFromPoint(window.innerWidth / 2, 2)) {
        const { backgroundColor, backgroundImage } = getComputedStyle(element);
        // Behind the page its pale ground lies as a picture over the colour (base.css).
        if (backgroundImage !== 'none') return 'a picture';
        if (backgroundColor !== 'rgba(0, 0, 0, 0)') return backgroundColor;
      }
      return 'nothing';
    };
    const look = () => {
      const head = document.querySelector('h1');
      const now = JSON.stringify({
        top: document.body && top(),
        // Without its width: the button beside it may still get other words.
        title: head?.textContent ?? '', at: box(head).split(' ').filter((_, index) => index !== 2).join(' '), header: box(head?.closest('header') ?? null), nav: box(document.querySelector('nav')),
        grey: [...document.querySelectorAll('[data-grey]')].some((one) => getComputedStyle(one).visibility === 'visible'),
        // Where the pink ends as long as it isn't known who she is.
        pink: head ? 0 : Math.round(document.querySelector('[data-placeholder] > :first-child')?.getBoundingClientRect().bottom ?? 0),
        words: /Sign out|Signed in/.test(document.body?.innerText ?? ''),
        cakes: document.querySelector('main li') !== null,
      });
      if (document.body && now !== seen.at(-1)) seen.push(now);
      requestAnimationFrame(look);
    };
    look();
  });
  const PINK = 'rgb(255, 230, 236)';
  interface Moment { top: string; title: string; at: string; header: string; nav: string; grey: boolean; pink: number; words: boolean; cakes: boolean }
  const moments = async (page: Page, title = 'Cakes') => {
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible({ timeout: 15_000 });
    const all = (await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).map((one) => JSON.parse(one) as Moment);
    // Pink from the first frame on, and never anything else in between. Whether that is the page's own pink
    // or Fofa's already depends on how fast the phone is.
    expect(all.filter(({ top }) => top !== PINK)).toEqual([]);
    // Then the page she stays on, and nothing moves.
    const hers = all.filter(({ title }) => title !== '');
    expect(new Set(hers.map(({ title, at, header, nav }) => [title, at, header, nav].join(' | '))).size, JSON.stringify(hers)).toBe(1);
    expect(hers[0]!.title).toBe(title);
    expect(all.filter(({ words }) => words)).toEqual([]);
    return all;
  };

  // The narrow one is a phone at 200 % text size. There the menu's button changes its height with its words.
  for (const [width, path, title] of [
    [390, '/', 'Cakes'], [390, '/pantry', 'Pantry'], [390, '/menu', 'Menu'], [195, '/', 'Cakes'], [195, '/pantry', 'Pantry'],
  ] as const) test(`on a slow first visit: pink, the head of ${title}, grey cards, and what is hers (${width})`, async ({ her: { page, client }, site }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(client, 'sample');
    await addCakes(client, ['Napoleon', 'Tiramisu']);
    await watch(page);
    await page.route('**/rest/v1/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await route.continue().catch(() => {});
    });
    await page.goto(site.url + path);
    const all = await moments(page, title);
    expect(all.some(({ grey, cakes }) => grey && !cakes)).toBe(true);
    // The cards take the place of the grey ones at once.
    const lastGrey = all.findLastIndex(({ grey }) => grey);
    expect(all[lastGrey + 1]).toMatchObject({ grey: false, cakes: true });
    // The pink doesn't get higher or lower when the title comes.
    const [, y, , height] = all.find((one) => one.header)!.header.split(' ').map(Number);
    if (width === 390 && path === '/') for (const { pink } of all) if (pink) expect(pink).toBe(y! + height!);
  });

  test('a page that comes in two pieces is pink before Fofa has a place in it', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ pieces: 800 });
    await watch(page);
    await page.goto(site.url);
    await moments(page);
  });

  test('from the icon: pink, and the page, without grey cards', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await page.close();
    const again = await context.newPage();
    await watch(again);
    await again.goto(site.url);
    expect((await moments(again)).filter(({ grey }) => grey)).toEqual([]);
  });

  test('before the sign-in page nothing looks like a page of hers', async ({ page, site }) => {
    await watch(page);
    await page.goto(site.url);
    await expect(button(page, 'Sign in with Google')).toBeVisible();
    const all = (await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).map((one) => JSON.parse(one) as Moment);
    expect(all.filter(({ title, nav, words }) => (title !== '' && title !== 'Fofa') || nav || words)).toEqual([]);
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
    await site.set({ release: 'next' });
    const back = async () => {
      await goes(page, 'away');
      await goes(page, 'back');
      await touch(page);
    };
    await back();
    await page.waitForTimeout(500);
    expect(await site.asked()).not.toContain('/sw.js');
    await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 61 * 1000; });
    await back();
    await expect(ready(page)).toBeVisible();
  });

  test('in another tab doesn’t disturb this one, which still finds all its parts', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await page.goto(`${site.url}/cakes/new`);
    await page.getByLabel('Cake', { exact: true }).fill('Lemon');
    const files = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0]!)).keys())
      .map(({ url }) => new URL(url).pathname).filter((path) => path.startsWith('/assets/')));
    const other = await context.newPage();
    await other.goto(site.url);
    await release(other, site);
    await button(other, 'Update').tap();
    await expect.poll(() => isNew(other).catch(() => false)).toBe(true);

    await page.getByLabel('Cake', { exact: true }).pressSequentially(' cake');
    await page.waitForTimeout(1000);
    await expect(page.getByLabel('Cake', { exact: true })).toHaveValue('Lemon cake');
    expect(await isNew(page)).toBe(false);
    // Whatever it hasn't loaded yet is still on the phone, though the server no longer has it.
    await site.set({ release: 'next', missing: '^/assets/' });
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
    await page.getByLabel('Cake', { exact: true }).fill('Lemon cake');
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
      needsChromium(page);
      test.slow();
      await seed(client, 'sample');
      await addCakes(client, ['Napoleon', 'Tiramisu']);
      await page.goto(site.url);
      await kept(page, CAKE);
      const start = await killable(page, info.outputPath('browser'));
      const first = await start();
      try {
        const { page: own } = first;
        await touchedAtOnce(own);
        await own.goto(site.url);
        await kept(own, CAKE);
        await copied(own);
        // It comes by itself as soon as she leaves a list, so in one case only after the recipe.
        if (how.startsWith('waited')) await release(own, site);
        await own.goto(`${site.url}/cakes/new`);
        await own.getByLabel('Cake', { exact: true }).fill('Lemon cake');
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
          await release(own, site);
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

test.describe('a new version comes by itself', () => {
  test.use({ untouched: true });
  const sameVisit = (page: Page) => page.evaluate(() => 'sameVisit' in window).catch(() => false);
  const mark = (page: Page) => page.evaluate(() => { Object.assign(window, { sameVisit: true }); });
  const moves = (page: Page) => expect.poll(() => isNew(page).catch(() => false), { timeout: 10_000 }).toBe(true);
  /** It is there, and she has touched something since Fofa opened. */
  const waits = async (page: Page, site: MySite) => {
    await mark(page);
    await touch(page);
    await release(page, site);
  };

  test('at the start, while she hasn’t touched anything, on the same address', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await page.goto(`${site.url}/menu`);
    await expect(heading(page, 'Menu')).toBeVisible();
    await site.set({ release: 'next' });
    await look(page);
    await moves(page);
    await expect(heading(page, 'Menu')).toBeVisible();
    await expect(ready(page)).toHaveCount(0);
  });

  test('at a start from an old copy that finds it', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await site.set({ release: 'next' });
    await page.goto(site.url);
    await moves(page);
    await expect(card(page)).toBeVisible();
  });

  test('not once she has touched something: then it is offered', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await waits(page, site);
    await expect(ready(page)).toBeVisible();
    await page.waitForTimeout(1000);
    expect(await sameVisit(page)).toBe(true);
  });

  test('when she goes away, also without a connection: address, place and filter are as they were', async ({ her: { page, client }, site, context }) => {
    await seed(client, 'sample');
    await addCakes(client, Array.from({ length: 30 }, (_, index) => `Honey cake ${index + 1}`));
    await visit(page, client, site);
    await button(page, 'Cakes').tap();
    await page.evaluate(() => window.scrollTo(0, 1500));
    await waits(page, site);
    await expect(ready(page)).toBeVisible();
    const top = await page.evaluate(() => window.scrollY);
    await context.setOffline(true);
    await goes(page, 'away');
    await moves(page);
    await expect(button(page, 'Cakes')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top);
  });

  test('when she comes back, if the phone had frozen Fofa before', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await waits(page, site);
    await expect(ready(page)).toBeVisible();
    await goes(page, 'back');
    await moves(page);
  });

  const busy: [string, (page: Page, context: BrowserContext) => Promise<void>][] = [
    ['a field in use', async (page) => { await page.getByLabel('Find a cake').tap(); }],
    ['a half-typed price', async (page) => {
      await card(page).tap();
      await price(page).fill('7');
    }],
    ['a price that can’t be one', async (page) => {
      await card(page).tap();
      await price(page).fill('0');
      await price(page).press('Enter');
      await price(page).blur();
    }],
    ['an open panel', async (page) => {
      await card(page).tap();
      await button(page, 'More actions').tap();
      await expect(page.getByRole('dialog')).toBeVisible();
    }],
    ['a recipe on the screen', async (page) => {
      await page.getByRole('link', { name: 'Add cake' }).first().tap();
      await page.getByLabel('Cake', { exact: true }).fill('Lemon');
      await page.getByLabel('Cake', { exact: true }).blur();
    }],
    ['Undo', async (page) => {
      await tab(page, 'Pantry').tap();
      await page.goBack();
      await card(page).tap();
      await price(page).fill('48');
      await price(page).press('Enter');
      await button(page, 'Back').tap();
      await expect(button(page, 'Undo')).toBeVisible();
    }],
    ['a save that waits', async (page, context) => {
      await card(page).tap();
      await price(page).fill('48');
      await context.setOffline(true);
      await price(page).press('Enter');
      await button(page, 'Back').tap();
      // The save alone: Undo has had its time.
      await expect(button(page, 'Undo')).toHaveCount(0, { timeout: 15_000 });
    }],
    ['a poster', async (page) => {
      await tab(page, 'Menu').tap();
      await page.getByRole('button', { name: /^Make/ }).tap();
      await expect(page.getByRole('dialog')).toBeVisible();
    }],
    ['a rate that isn’t saved', async (page) => {
      await button(page, 'Settings').tap();
      await page.getByLabel('Your hourly rate').fill('14');
      await page.getByLabel('Your hourly rate').blur();
    }],
  ];
  for (const [what, begin] of busy) test(`never over ${what}, neither away nor back`, async ({ her: { page, client }, site, context }) => {
    await seed(client, 'sample');
    await addCakes(client, Array.from({ length: 9 }, (_, index) => `Honey cake ${index + 1}`));
    await visit(page, client, site);
    // It is on the phone already, and waits.
    await waits(page, site);
    await begin(page, context);
    expect(await isNew(page)).toBe(false);
    await mark(page);
    await goes(page, 'away');
    await page.waitForTimeout(700);
    await goes(page, 'back');
    await page.waitForTimeout(700);
    expect(await sameVisit(page)).toBe(true);
  });

  test('never while Google opens', async ({ page, site }) => {
    await page.route('**/auth/v1/authorize*', (route) => route.fulfill({ status: 204 }));
    await page.goto(site.url);
    await copied(page);
    await waits(page, site);
    await page.getByRole('button', { name: 'Sign in with Google' }).tap();
    await goes(page, 'away');
    await page.waitForTimeout(700);
    expect(await sameVisit(page)).toBe(true);
  });

  test('in one tab, and the other one isn’t disturbed', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await page.goto(`${site.url}/cakes/new`);
    await page.getByLabel('Cake', { exact: true }).fill('Lemon');
    await mark(page);
    const other = await context.newPage();
    await other.goto(site.url);
    await expect(card(other)).toBeVisible();
    await site.set({ release: 'next' });
    await look(other);
    await moves(other);
    await page.getByLabel('Cake', { exact: true }).pressSequentially(' cake');
    await page.waitForTimeout(1000);
    await expect(page.getByLabel('Cake', { exact: true })).toHaveValue('Lemon cake');
    expect(await sameVisit(page)).toBe(true);
  });

  test('once at most: one that doesn’t move in is offered, and there is no loop', async ({ her: { page, client }, site }) => {
    // The worker doesn't take the word.
    await page.addInitScript(() => {
      const { postMessage } = ServiceWorker.prototype;
      ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...all: unknown[]) {
        if (all[0] !== 'update') (postMessage as (...all: unknown[]) => void).apply(this, all);
      };
      sessionStorage.setItem('starts', String(Number(sessionStorage.getItem('starts')) + 1));
    });
    await visit(page, client, site);
    const starts = () => page.evaluate(() => Number(sessionStorage.getItem('starts')));
    const before = await starts();
    await site.set({ release: 'next' });
    await look(page);
    await expect(ready(page)).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(6000);
    expect(await starts()).toBe(before + 1);
  });

  test('and hangs: the rescue gives her Fofa back', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await site.set({ release: 'waits' });
    await look(page);
    await expect(page.locator('[data-start]')).toBeAttached({ timeout: 10_000 });
    await page.close();
    await context.setOffline(true);
    await expect.poll(async () => {
      const own = await context.newPage();
      await own.goto(site.url, { waitUntil: 'commit' });
      await own.waitForTimeout(1500);
      const there = await card(own).count() > 0;
      await own.close();
      return there;
    }, { timeout: 25_000 }).toBe(true);
  });
});

test('Settings says at the very end which version this is', async ({ her: { page }, site }) => {
  await page.goto(`${site.url}/settings`);
  const line = page.getByRole('main').getByText(/^Version of \d{1,2} [A-Z][a-z]+, \d\d:\d\d$/);
  await expect(line).toBeVisible();
  const text = (await page.getByRole('main').innerText()).trim();
  expect(text.endsWith(await line.innerText())).toBe(true);
  // Built just now, in the time of this phone.
  const [day, month] = await page.evaluate(() => [new Date().getDate(), new Intl.DateTimeFormat('en-GB', { month: 'long' }).format()]);
  expect(await line.innerText()).toContain(`${day} ${month}`);
  await checkPage(page);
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
      await site.set({ release: 'next', ...trouble });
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
    needsChromium(page);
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
    await site.set({ release: 'next' });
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
    await site.set({ release: 'next', nextPage: true });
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
    await site.set({ release: 'next' });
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
    await site.set({ release: 'next' });
    await button(page, 'Try again').tap();
    await expect(page.getByRole('main')).toContainText('White sugar 1 kg');
    expect(await isNew(page)).toBe(true);
  });

  test('a part that is still coming shows the screen’s own header, never nothing', async ({ her: { page, client }, site }) => {
    needsChromium(page);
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

test('the last release at an address that Fofa leaves says where it went', async ({ her: { page, client }, site, context }) => {
  await visit(page, client, site);
  await release(page, site, 'moved');
  await page.close();
  const again = await context.newPage();
  await again.goto(site.url);
  await expect(again.getByText('Fofa has moved. Go on at its new address.')).toBeVisible();
  await expect(card(again)).toBeVisible();
  await button(again, 'Open').tap();
  await expect(again).toHaveURL(`http://localhost:${PORT}/?new`);
});

test.describe('installing', () => {
  test('Settings offers it only while the phone does', async ({ her: { page }, site }) => {
    needsChromium(page);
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

  test('Safari on an iPhone never offers it: Settings shows how, except from the home screen and in other browsers', async ({ her: { page }, site, context }) => {
    const open = async (standalone: boolean | undefined, agent?: string) => {
      const own = await context.newPage();
      await own.addInitScript(([key, value]) => localStorage.setItem(key, value), await sessionOf(page, site.url));
      await own.addInitScript(({ standalone, agent }) => {
        Object.defineProperty(navigator, 'standalone', { value: standalone });
        Object.defineProperty(navigator, 'userAgent', { value: agent });
      }, {
        standalone,
        agent: agent ?? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
      });
      await own.goto(`${site.url}/settings`);
      await expect(own.getByText('Your usual costs')).toBeVisible();
      return own;
    };
    for (const own of [
      await open(true), await open(undefined),
      await open(false, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1'),
    ]) {
      await expect(own.getByText('Put Fofa on your home screen')).toHaveCount(0);
      expect(await own.locator('link[rel=apple-touch-startup-image]').count()).toBeLessThanOrEqual(1);
      await own.close();
    }
    const own = await open(false);
    await button(own, 'Show me how').tap();
    const panel = own.getByRole('dialog', { name: 'Put Fofa on your home screen' });
    await expect(panel.getByRole('listitem')).toHaveText([
      'Tap Share. If you don’t see it, tap first.', 'Scroll down and tap Add to Home Screen.', 'AddTap Add, at the top.',
    ]);
    await expect(panel).toContainText('You’ll sign in once more there. Then Fofa also opens without a connection, and keeps what you type.');
    await checkPage(own);
    await panel.getByRole('button', { name: 'Close' }).tap();
    await expect(panel).toHaveCount(0);
    // The start picture is as large as the screen, and pink all over.
    expect(await own.evaluate(async () => {
      const picture = new Image();
      picture.src = document.querySelector<HTMLLinkElement>('link[rel=apple-touch-startup-image]')!.href;
      await picture.decode();
      const { width, height } = window.screen;
      const pen = new OffscreenCanvas(1, 1).getContext('2d')!;
      pen.drawImage(picture, 0, 0);
      return [picture.naturalWidth === Math.min(width, height) * devicePixelRatio, picture.naturalHeight === Math.max(width, height) * devicePixelRatio,
        [...pen.getImageData(0, 0, 1, 1).data].join()];
    })).toEqual([true, true, '255,230,236,255']);
  });

  test('once it is installed, Fofa asks the phone to keep what is hers', async ({ her: { page }, site, context }) => {
    for (const installed of [false, true]) {
      const own = await context.newPage();
      await own.addInitScript((installed) => {
        const { matchMedia } = window;
        window.matchMedia = (query) => (installed && query.includes('standalone') ? matchMedia('all') : matchMedia(query));
        StorageManager.prototype.persist = async () => { Object.assign(window, { asked: true }); return false; };
      }, installed);
      await own.goto(site.url);
      await copied(own);
      await own.waitForTimeout(300);
      expect(await own.evaluate(() => 'asked' in window)).toBe(installed);
      await own.close();
    }
    await expect(page).toHaveURL('about:blank');
  });

  test('from the home screen of an iPhone it has its name, its icon and a status bar', async ({ page, site }) => {
    await page.goto(site.url);
    for (const [name, content] of [
      ['apple-mobile-web-app-capable', 'yes'], ['apple-mobile-web-app-title', 'Fofa'], ['apple-mobile-web-app-status-bar-style', 'default'],
    ] as const) await expect(page.locator(`meta[name=${name}]`)).toHaveAttribute('content', content);
    await expect(page.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href', '/apple-touch-icon.png');
  });

  test('Google’s sheet closed without a word: the button works again', async ({ page, site }) => {
    // As on an iPhone's home screen: Fofa's own page never leaves.
    await page.route('**/auth/v1/authorize*', (route) => route.fulfill({ status: 204 }));
    await page.goto(site.url);
    await page.getByRole('button', { name: 'Sign in with Google' }).tap();
    await expect(page.getByRole('button', { name: 'Opening Google…' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible({ timeout: 7000 });
  });

  test('the phone finds the name, the colours and the icons', async ({ page, site, context }) => {
    needsChromium(page);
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
