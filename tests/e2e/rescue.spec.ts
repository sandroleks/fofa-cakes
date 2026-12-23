// What could leave her stuck for good, with Fofa not starting again whatever she does. Each test is an
// attack first: storage that fails, a page the browser refuses, a release that should never have come out.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ownBrowser } from './browser';
import { kept, onDevice } from './device';
import type { Site } from './server';
import { needsChromium, seed, sessionOf } from './session';
import {
  addCakes, BROKEN, button, CAKE, card, checkPage, copied, copies, expect, heading, isNew, look, price, priceOf, ready, release, tab, test, touchedAtOnce, visit, type MySite,
} from './site';

const TOO_OLD = 'This Fofa is too old. Update to go on.';

test.use({ serviceWorkers: 'allow' });
test.beforeEach(({}, info) => {
  test.skip(!['phone', 'iphone'].includes(info.project.name), 'checked on the phone size');
});

/** Does something to the copy of the app on this phone. */
const spoil = (page: Page, files: string, how: 'delete' | 'damage' | 'redirect') => page.evaluate(async ({ files, how }) => {
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const { url } of await cache.keys()) {
      if (!new RegExp(files).test(new URL(url).pathname)) continue;
      if (how === 'delete') await cache.delete(url);
      else if (how === 'redirect') await cache.put(url, await fetch('/pages/index.html'));
      else await cache.put(url, new Response('throw new Error("damaged")', { headers: { 'content-type': 'text/javascript' } }));
    }
  }
}, { files, how });

/** Opens Fofa twice, and closes it before it could say that it had started. */
async function closeAtOnce(context: BrowserContext, site: MySite): Promise<void> {
  for (const _ of [1, 2]) {
    const own = await context.newPage();
    await own.addInitScript(() => { ServiceWorker.prototype.postMessage = () => {}; });
    await own.goto(site.url, { waitUntil: 'commit' });
    await own.waitForTimeout(200);
    await own.close();
  }
}

/** Opens Fofa from closed until it has come to nothing twice. The first time it may still be the version before. */
async function openInVain(context: BrowserContext, site: MySite): Promise<void> {
  for (let times = 0, vain = 0; vain < 2; times++) {
    expect(times).toBeLessThan(3);
    const own = await context.newPage();
    await own.goto(site.url, { waitUntil: 'commit' });
    await own.waitForTimeout(1200);
    if (await own.locator('[data-start]').count() > 0) vain += 1;
    await own.close();
  }
}

/** Asked on a page that isn't Fofa itself. */
async function copiesOf(context: BrowserContext, site: MySite): Promise<string[]> {
  const own = await context.newPage();
  await own.goto(`${site.url}/icon-192.png`);
  const names = await own.evaluate(() => caches.keys());
  await own.close();
  return names;
}

test.describe('the phone’s storage', () => {
  for (const [how, what] of [['fails', 'fails'], ['silent', 'never answers']] as const) {
    test(`${what}: Fofa starts from the network`, async ({ her: { page, client }, site }) => {
      await seed(client, 'sample');
      await site.set({ storage: true });
      await page.goto(site.url);
      await kept(page, CAKE);
      await copied(page);
      await page.evaluate((storage) => navigator.serviceWorker.controller!.postMessage({ storage }), how);
      await page.goto(site.url);
      await expect(card(page)).toBeVisible({ timeout: 15_000 });
      await tab(page, 'Pantry').tap();
      await expect(page.getByRole('main')).toContainText('White sugar 1 kg', { timeout: 15_000 });
    });
  }
});

test('slow storage and a dead connection: Fofa starts as soon as one of them answers', async ({ her: { page, client }, site }) => {
  test.slow();
  await seed(client, 'sample');
  await site.set({ storage: true });
  await page.goto(site.url);
  await kept(page, CAKE);
  await copied(page);
  await page.evaluate(() => navigator.serviceWorker.controller!.postMessage({ storage: 'slow' }));
  await site.set({ silent: '.' });
  await page.goto(site.url, { waitUntil: 'commit', timeout: 40_000 });
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
});

test.describe('a page that was sent on from another address', () => {
  test('is never kept: browsers refuse it as an answer', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ redirect: '^/index\\.html$' });
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await page.waitForTimeout(2500);
    expect(await copies(page)).toEqual([]);
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    // Once the server is right again, so is the copy.
    await site.set({});
    await page.goto(site.url);
    await copied(page);
  });

  test('in a copy that has one already is replaced', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await site.set({ redirect: '^/pages/index\\.html$' });
    await spoil(page, '^/index', 'redirect');
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await expect.poll(() => page.evaluate(async () => (await caches.match('/index.html'))?.redirected)).toBe(false);
    await context.setOffline(true);
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
  });

  test('comes from nowhere: the server is told to send nothing on', () => {
    const settings = JSON.parse(readFileSync('vercel.json', 'utf8'));
    for (const name of ['cleanUrls', 'trailingSlash', 'redirects']) expect(settings).not.toHaveProperty(name);
  });
});

test.describe('a release that never gets to its start', () => {
  test('is replaced after two starts, and she can’t get stuck on it again', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await release(page, site, 'waits');
    await page.close();
    await openInVain(context, site);
    // Without a connection the version before helps out.
    await context.setOffline(true);
    const kitchen = await context.newPage();
    await kitchen.goto(site.url);
    await expect(card(kitchen)).toBeVisible();
    expect(await isNew(kitchen)).toBe(false);
    await kitchen.close();
    await context.setOffline(false);

    await site.set({ release: 'next' });
    const again = await context.newPage();
    const had = await copiesOf(context, site);
    await again.goto(site.url);
    await expect(card(again)).toBeVisible();
    expect(await isNew(again)).toBe(true);
    // It moves in without a word: it is what she sees already.
    await expect.poll(async () => (await copies(again)).some((name) => !had.includes(name))).toBe(true);
    await expect.poll(() => again.evaluate(async () => {
      const { active, waiting, installing } = await navigator.serviceWorker.ready;
      return [active?.state, waiting, installing];
    })).toEqual(['activated', null, null]);
    await expect(ready(again)).toHaveCount(0);
    await context.setOffline(true);
    await again.reload();
    await expect(card(again)).toBeVisible();
    expect(await again.evaluate(() => (window as unknown as { fofaNext: string[] }).fofaNext[0])).toContain('next');
  });

  test('also when it keeps the phone busy, and only killing Fofa helps', async ({ her: { page, client }, site }, info) => {
    needsChromium(page);
    test.slow();
    await seed(client, 'sample');
    const session = await sessionOf(page, site.url);
    const open = async () => {
      const browser = await ownBrowser(info.outputPath('browser'));
      const own = await browser.context.newPage();
      await touchedAtOnce(own);
      await own.addInitScript(([key, value]) => localStorage.setItem(key, value), session);
      return { own, kill: browser.kill };
    };
    const first = await open();
    try {
      await first.own.goto(site.url);
      await kept(first.own, CAKE);
      await copied(first.own);
      await release(first.own, site, 'hangs');
    } finally {
      await first.kill();
    }
    for (const _ of [1, 2]) {
      const { own, kill } = await open();
      own.goto(site.url, { waitUntil: 'commit' }).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await kill();
    }
    await site.set({ release: 'next' });
    const last = await open();
    try {
      await last.own.goto(site.url);
      await expect(card(last.own)).toBeVisible({ timeout: 15_000 });
      expect(await isNew(last.own)).toBe(true);
    } finally {
      await last.kill();
    }
  });

  test('two starts she closed at once cost her nothing, offline, on a dead connection, with the server out of order, or in a hotel', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    const quick = () => closeAtOnce(context, site);
    await quick();
    await context.setOffline(true);
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await context.setOffline(false);
    for (const trouble of [{ silent: '^/$' }, { error: '^/$' }, { hotel: '^/$' }]) {
      await page.waitForTimeout(300);
      await quick();
      await site.set(trouble);
      await page.goto(site.url);
      await expect(card(page)).toBeVisible({ timeout: 15_000 });
      expect(await site.asked()).toContain('/');
    }
  });

  test('a version that has started once is never given up for an older one', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await release(page, site);
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    await expect(card(page)).toBeVisible();
    await page.waitForTimeout(500);
    await page.close();
    await closeAtOnce(context, site);
    await context.setOffline(true);
    const again = await context.newPage();
    await again.goto(site.url);
    await expect(card(again)).toBeVisible();
    expect(await isNew(again)).toBe(true);
  });

  test('two bad releases in a row: offline the last one that worked is still there', async ({ her: { page, client }, site, context }) => {
    test.slow();
    await visit(page, client, site);
    await release(page, site, 'waits');
    await page.close();
    await openInVain(context, site);
    await site.set({ release: 'throws' });
    const had = await copiesOf(context, site);
    const third = await context.newPage();
    await third.goto(site.url);
    await expect(third.getByRole('alert')).toContainText(BROKEN);
    await expect.poll(async () => (await copies(third)).some((name) => !had.includes(name))).toBe(true);
    await third.close();
    await context.setOffline(true);
    // Whichever of the two it tries first: after a few starts she has her cakes.
    await expect.poll(async () => {
      const own = await context.newPage();
      await own.goto(site.url, { waitUntil: 'commit' });
      await own.waitForTimeout(1500);
      const there = await card(own).count() > 0;
      await own.close();
      return there;
    }, { timeout: 25_000 }).toBe(true);
  });

  test('and throws instead: she is told soon, and gets the next one', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await release(page, site, 'throws');
    await page.close();
    const again = await page.context().newPage();
    await again.goto(site.url);
    await expect(again.getByRole('alert')).toContainText(BROKEN, { timeout: 4000 });
    await site.set({ release: 'next' });
    await button(again, 'Try again').tap();
    await expect(card(again)).toBeVisible();
    expect(await isNew(again)).toBe(true);
  });
});

test.describe('a damaged file', () => {
  /** A phone whose browser keeps files as the server says. While Playwright looks at requests, it doesn't. */
  const plainPhone = async (browser: Browser, info: TestInfo, page: Page, site: MySite, serviceWorkers: 'allow' | 'block') => {
    const session = await sessionOf(page, site.url);
    const context = await browser.newContext({ ...info.project.use, serviceWorkers });
    const own = await context.newPage();
    await own.addInitScript(([key, value]) => localStorage.setItem(key, value), session);
    return own;
  };

  test('in the copy: the next start gets it anew', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await spoil(page, '/assets/index-.*js', 'damage');
    await page.goto(site.url);
    await expect(card(page)).toBeVisible({ timeout: 15_000 });
    await copied(page);
    await context.setOffline(true);
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
  });

  test('and the connection breaks right after “Try again” has got the files: Fofa still starts', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await spoil(page, '/assets/index-.*js', 'damage');
    await site.set({ error: '^/$' });
    await page.goto(site.url);
    await expect(card(page)).toBeVisible({ timeout: 15_000 });
    expect(await copies(page)).toHaveLength(1);
  });

  /** How long each file is, as the page gets it. */
  const lengths = (page: Page, files: readonly string[]) => page.evaluate((files) =>
    Promise.all(files.map(async (path) => (await (await fetch(path)).arrayBuffer()).byteLength)), files);
  const filesOf = (page: Page, pattern: string) => page.evaluate(async (pattern) =>
    (await (await caches.open((await caches.keys())[0]!)).keys()).map(({ url }) => new URL(url).pathname).filter((path) => new RegExp(pattern).test(path)), pattern);

  test('of the version before never gets into the new one', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    const fonts = await filesOf(page, 'woff2$');
    const right = await lengths(page, fonts);
    await spoil(page, 'woff2$', 'damage');
    await release(page, site);
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    // The one before is still there, with its damaged files.
    expect(await copies(page)).toHaveLength(2);
    expect(await lengths(page, fonts)).toEqual(right);
  });

  test('that nobody notices is replaced within a week', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    const styles = await filesOf(page, 'css$');
    const right = await lengths(page, styles);
    await spoil(page, 'css$', 'damage');
    await page.evaluate(async () => {
      const copy = await caches.open((await caches.keys())[0]!);
      await copy.put('/__whole', new Response(String(Date.now() - 8 * 24 * 60 * 60 * 1000)));
    });
    await page.goto(site.url);
    await expect.poll(() => lengths(page, styles)).toEqual(right);
  });

  test('that the browser itself has kept: “Try again” asks for it anew', async ({ her: { page: first, client }, site, browser }, info) => {
    await seed(client, 'sample');
    const page = await plainPhone(browser, info, first, site, 'block');
    await site.set({ damaged: '/assets/index-.*js' });
    await page.goto(site.url);
    await expect(page.getByRole('alert')).toContainText(BROKEN, { timeout: 10_000 });
    await site.set({});
    await button(page, 'Try again').tap();
    await expect(card(page)).toBeVisible();
    await page.context().close();
  });

  test('of a screen: “Try again” asks for it anew, too', async ({ her: { page: first, client }, site, browser }, info) => {
    await seed(client, 'sample');
    const page = await plainPhone(browser, info, first, site, 'allow');
    await site.set({ damaged: '/assets/Pantry-.*js' });
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await tab(page, 'Pantry').tap();
    await expect(page.getByRole('alert')).toContainText('Couldn’t open this page.');
    // Never taken for the real one.
    await page.waitForTimeout(1500);
    expect(await copies(page)).toEqual([]);
    await site.set({});
    await button(page, 'Try again').tap();
    await expect(page.getByRole('main')).toContainText('White sugar 1 kg');
    await copied(page);
    await page.context().close();
  });

  test('isn’t carried into the next version', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    const sizes = () => page.evaluate(async () => {
      const name = (await caches.keys()).at(-1)!;
      const cache = await caches.open(name);
      const fonts = (await cache.keys()).filter(({ url }) => url.endsWith('.woff2'));
      return Promise.all(fonts.map(async (one) => (await (await cache.match(one))!.arrayBuffer()).byteLength));
    });
    const before = await sizes();
    await spoil(page, 'figtree.*woff2|fraunces.*woff2', 'damage');
    await release(page, site);
    expect((await sizes()).sort()).toEqual(before.sort());
  });
});

test.describe('the copy', () => {
  test('is made again as soon as it is gone, not only with the next version', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await page.evaluate(async () => { for (const name of await caches.keys()) await caches.delete(name); });
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await copied(page);
    await context.setOffline(true);
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
  });

  test('is there after one look at the sign-in page', async ({ page, site, context }) => {
    await page.goto(site.url);
    await expect(button(page, 'Sign in with Google')).toBeVisible();
    await copied(page);
    await context.setOffline(true);
    await page.goto(site.url);
    await expect(button(page, 'Sign in with Google')).toBeVisible();
  });

  test('that is whole isn’t loaded twice', async ({ her: { page, client }, site }) => {
    needsChromium(page); // In tests, Safari's engine loses the copy together with its worker.
    await visit(page, client, site);
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).unregister(); });
    await site.set({});
    await page.goto(site.url);
    await copied(page);
    await page.waitForTimeout(500);
    expect(await site.asked()).not.toContain('/index.html');
  });

  test('isn’t touched by a start that works, however many there are', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    const madeAt = () => page.evaluate(async () => (await caches.match('/__whole'))!.text());
    const before = await madeAt();
    await site.set({});
    for (let times = 0; times < 4; times++) {
      await page.goto(site.url);
      await expect(card(page)).toBeVisible();
      await page.waitForTimeout(500);
    }
    // Always from the copy, and never written anew.
    expect(await site.asked()).not.toContain('/');
    expect(await madeAt()).toBe(before);
  });

  test('exists three times at most, and what was left behind is cleared at the next start', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    for (const name of ['next', 'third', 'waits', 'throws']) {
      await site.set({ release: name });
      const had = await page.evaluate(() => caches.keys());
      await look(page);
      // The newest one is whole, and the others have made room.
      await expect.poll(async () => (await copies(page)).some((one) => !had.includes(one))).toBe(true);
      await expect.poll(async () => (await page.evaluate(() => caches.keys())).length).toBeLessThanOrEqual(3);
    }
    await site.set({});
    await page.evaluate(async () => {
      for (const name of ['fofa-app-old1', 'fofa-app-old2']) await (await caches.open(name)).put('/__used', new Response('1'));
      await (await caches.open('fofa-app-half')).put('/assets/half.js', new Response(''));
      await caches.open('someone-elses');
    });
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await expect.poll(async () => (await page.evaluate(() => caches.keys())).filter((name) => /old|half/.test(name)).length).toBeLessThanOrEqual(1); // as the one before
    expect(await page.evaluate(() => caches.has('someone-elses'))).toBe(true);
  });

  test('of a version that is still loading survives an update to the one before it', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await release(page, site);
    await expect(ready(page)).toBeVisible();
    await site.set({ release: 'third', slow: '/assets/(Menu|Cake)-' });
    void look(page).catch(() => {});
    await expect.poll(async () => (await page.evaluate(() => caches.keys())).length).toBe(3);
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state), { timeout: 15_000 }).toBe('installed');
    // It didn't have to begin again.
    expect((await site.asked()).filter((path) => path === '/index.html')).toHaveLength(1);
    await page.close();
    await context.setOffline(true);
    const again = await context.newPage();
    await again.goto(site.url);
    await expect(card(again)).toBeVisible();
    expect(await again.evaluate(() => (window as unknown as { fofaNext: string[] }).fofaNext[0])).toContain('third');
  });

  test('leaves alone what isn’t a question for a file', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await site.set({});
    const script = await page.evaluate(() => new URL(document.querySelector<HTMLScriptElement>('script[type=module]')!.src).pathname);
    await page.evaluate((path) => fetch(path, { method: 'POST' }), script);
    expect(await site.asked()).toContain(script);
    // The browser never keeps the worker itself, nor what it takes in.
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).updateViaCache)).toBe('none');
  });
});

test.describe('someone else’s script in the page', () => {
  /** Her cakes are there, and stay. */
  const stands = async (page: Page) => {
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    await expect(card(page)).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  };
  for (const [foreign, what] of [
    ['gone', 'can’t be loaded'], ['silent', 'never comes'], ['throws', 'throws an error'], ['first', 'can’t be loaded, and stands before Fofa’s own'],
  ] as const) {
    test(`that ${what}: Fofa starts, online and offline, and moves to a new version`, async ({ her: { page, client }, site, context }) => {
      test.slow();
      await seed(client, 'sample');
      await site.set({ foreign });
      await page.goto(site.url, { waitUntil: 'commit' });
      await stands(page);
      await kept(page, CAKE);
      await copied(page);
      // Every start is known as one that worked, and comes from the copy.
      await site.set({ foreign });
      for (let times = 0; times < 3; times++) {
        await page.goto(site.url, { waitUntil: 'commit' });
        await stands(page);
      }
      expect(await site.asked()).not.toContain('/');
      await context.setOffline(true);
      for (let times = 0; times < 3; times++) {
        await page.goto(site.url, { waitUntil: 'commit' });
        await stands(page);
      }
      await context.setOffline(false);
      await site.set({ foreign, release: 'next' });
      await look(page);
      await button(page, 'Update').tap();
      await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
      await stands(page);
      await context.setOffline(true);
      await page.goto(site.url, { waitUntil: 'commit' });
      await stands(page);
      expect(await isNew(page)).toBe(true);
    });
  }

  test('that throws while Fofa is still coming: it waits for its own files, and doesn’t begin again', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ foreign: 'throws', slow: '/assets/index-.*js' });
    await page.goto(site.url, { waitUntil: 'commit' });
    await stands(page);
    expect((await site.asked()).filter((path) => path === '/' || path === '/index.html')).toEqual(['/', '/index.html']); // the second for the copy
  });

  test('and an error of Fofa’s own that it gets over: what has started meanwhile isn’t written over', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    // It starts while the rescue is still asking the network, and that doesn't answer well.
    await site.set({ slow: '/assets/index-.*js|^/index\\.html$', slowBy: 1500, error: '^/index\\.html$' });
    await page.addInitScript(() => {
      setTimeout(() => window.dispatchEvent(new ErrorEvent('error', { filename: `${location.origin}/assets/index-x.js` })), 100);
    });
    await page.goto(site.url, { waitUntil: 'commit' });
    await stands(page);
    expect(await site.asked()).toContain('/index.html');
  });

  test('doesn’t make “Try again” fail', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ foreign: 'gone', cut: '/assets/index-.*js' });
    await page.goto(site.url);
    await expect(page.getByRole('alert')).toContainText(BROKEN);
    await site.set({ foreign: 'gone' });
    await button(page, 'Try again').tap();
    await stands(page);
  });
});

test.describe('when Fofa stops', () => {
  test('because its place in the page was emptied, or React gives up: she is told, and it opens again', async ({ her: { page, client }, site, context }) => {
    await site.set({ release: 'next' });
    await visit(page, client, site);
    await context.setOffline(true);
    const told = page.getByRole('alert').filter({ hasText: 'Something went wrong. Try again.' });
    // Without any error.
    await page.evaluate(() => document.getElementById('root')!.replaceChildren());
    await expect(told).toBeVisible();
    await button(page, 'Try again').tap();
    await expect(card(page)).toBeVisible();
    await page.evaluate(() => { Object.assign(window, { fofaFalls: true }); });
    await tab(page, 'Pantry').tap();
    await expect(told).toBeVisible();
    await button(page, 'Try again').tap();
    await expect(page.getByRole('main')).toContainText('White sugar 1 kg');
  });

  test('after it had started, it opens again offline', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await context.setOffline(true);
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await page.evaluate(() => {
      document.getElementById('root')!.replaceChildren();
      setTimeout(() => { throw new Error('it stopped'); });
    });
    await expect(page.getByRole('alert')).toContainText('Something went wrong. Try again.');
    await checkPage(page);
    await button(page, 'Try again').tap();
    await expect(card(page)).toBeVisible();
  });

  test('or nothing arrives at all, it says so after 20 seconds', async ({ page, site }) => {
    await site.set({ silent: '/assets/index-.*js' });
    await page.clock.install();
    await page.goto(site.url, { waitUntil: 'commit' });
    await page.locator('[data-start]').waitFor({ state: 'attached' });
    await page.clock.fastForward(15_000);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.clock.fastForward(6000);
    await expect(page.getByRole('alert')).toContainText(BROKEN);
  });

  test('or a screen never arrives, it says that it is loading, and the rest goes on', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ silent: '/assets/Cake-.*js' });
    await page.goto(site.url);
    await card(page).tap();
    await expect(heading(page, CAKE)).toBeVisible();
    await expect(page.getByText('Loading…')).toBeVisible({ timeout: 3000 });
    await page.goBack();
    await expect(card(page)).toBeVisible();
    // The other screens and the worker don't wait for it for ever.
    await expect.poll(() => site.asked(), { timeout: 20_000 }).toContain('/sw.js');
  });
});

test.describe('a version that is too old for the database', () => {
  test('saves nothing more, keeps what is hers, and goes on after “Update”', async ({ her: { page, client }, site, context }) => {
    await seed(client, 'sample');
    await addCakes(client, ['Napoleon']);
    await visit(page, client, site);
    await page.goto(`${site.url}/cakes/new`);
    await page.getByLabel('Cake', { exact: true }).fill('Lemon cake');
    await expect.poll(() => onDevice(page)).toContain('Lemon cake');
    await page.goto(site.url);
    await card(page, 'Napoleon').tap();
    await price(page).fill('55');
    await context.setOffline(true);
    await price(page).press('Enter');
    await expect.poll(() => onDevice(page)).toContain('"myPrice":55');
    await page.evaluate(() => localStorage.removeItem('fofa-fine'));
    await page.goto('about:blank');
    // The answer comes after her sign-in is known: until then nothing may go out.
    // The new version can't come by itself: its worker isn't there.
    await site.set({ release: 'next', oldest: 50, slow: '/oldest', missing: '^/sw\\.js$' });
    await context.setOffline(false);
    await page.goto(site.url);
    await expect(page.getByRole('alert')).toContainText(TOO_OLD);
    await expect(page.getByRole('button')).toHaveText(['Update']);
    await checkPage(page);
    await page.waitForTimeout(2000);
    expect(await priceOf(client, 'Napoleon')).toBe(30);
    // Without a connection there is nothing it could spoil.
    await context.setOffline(true);
    await page.goto(site.url);
    await expect(card(page)).toBeVisible();
    await context.setOffline(false);
    await page.goto(site.url);
    await expect(page.getByRole('alert')).toContainText(TOO_OLD);
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    await expect(card(page)).toBeVisible();
    await expect.poll(() => priceOf(client, 'Napoleon')).toBe(55);
    await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'Lemon cake' })).toContainText('Unsaved changes');
  });

  /** When this phone last heard that the version is fine, and for which one. */
  const heard = (page: Page, hoursAgo: number, other: { version?: number; script?: string } = {}) => page.evaluate(({ hoursAgo, other }) => {
    const note = JSON.parse(localStorage.getItem('fofa-fine') ?? '{}') as object;
    localStorage.setItem('fofa-fine', JSON.stringify({ ...note, at: Date.now() - hoursAgo * 60 * 60 * 1000, ...other }));
  }, { hoursAgo, other });

  /** She has finished a price without a connection, and Fofa is closed. Then she comes back. */
  const comesBack = async (page: Page, client: SupabaseClient, site: MySite, context: BrowserContext, state: Site, note?: number | [number, Parameters<typeof heard>[2]]) => {
    await visit(page, client, site);
    await card(page).tap();
    await price(page).fill('55');
    await context.setOffline(true);
    await price(page).press('Enter');
    await expect.poll(() => onDevice(page)).toContain('"myPrice":55');
    if (Array.isArray(note)) await heard(page, ...note);
    else if (note !== undefined) await heard(page, note);
    await page.goto('about:blank');
    await site.set(state);
    await context.setOffline(false);
    await page.goto(site.url);
  };
  /** Another release has come, and the database with it. */
  const CHANGED = { release: 'next', oldest: 50 };

  for (const [what, trouble] of [['never comes', { silent: '/oldest' }], ['is an error', { error: '/oldest' }]] as const) {
    test(`yesterday’s yes is enough for today: she saves, also when the answer ${what}`, async ({ her: { page, client }, site, context }) => {
      test.slow();
      await comesBack(page, client, site, context, trouble, 23);
      await expect.poll(() => priceOf(client), { timeout: 4000 }).toBe(55);
      await card(page).tap();
      await price(page).fill('56');
      await price(page).press('Enter');
      await expect.poll(() => priceOf(client), { timeout: 4000 }).toBe(56);
      // Not a word about it, however long it takes.
      for (let times = 0; times < 16; times++) {
        await expect(page.getByText(/Can’t reach Fofa/)).toHaveCount(0);
        await page.waitForTimeout(500);
      }
      await price(page).fill('57');
      await price(page).press('Enter');
      await expect.poll(() => priceOf(client), { timeout: 4000 }).toBe(57);
    });
  }

  for (const [what, note] of [
    ['of 25 hours ago', 25], ['from the future', -2], ['for another version', [1, { version: 0 }]], ['for other files', [1, { script: '/assets/index-other.js' }]],
  ] as [string, number | [number, Parameters<typeof heard>[2]]][]) {
    test(`a yes ${what} doesn’t count: nothing is sent`, async ({ her: { page, client }, site, context }) => {
      await comesBack(page, client, site, context, { silent: '/oldest' }, note);
      await expect(card(page)).toBeVisible();
      await page.waitForTimeout(6000);
      expect(await priceOf(client)).toBe(null);
      expect(await onDevice(page)).toContain('"myPrice":55');
    });
  }

  test('is stopped, too, when someone else’s script stands first in the page', async ({ her: { page, client }, site, context }) => {
    await site.set({ foreign: 'first' });
    await comesBack(page, client, site, context, { ...CHANGED, foreign: 'first' }, 25);
    await expect(page.getByRole('alert')).toContainText(TOO_OLD);
    expect(await priceOf(client)).toBe(null);
  });

  test('is stopped within the day, too, and what waits stays kept', async ({ her: { page, client }, site, context }) => {
    // The answer isn't there yet when her sign-in is: Fofa waits a moment for it.
    await comesBack(page, client, site, context, { ...CHANGED, slow: '/oldest', slowBy: 700 }, 1);
    await expect(page.getByRole('alert')).toContainText(TOO_OLD);
    await page.waitForTimeout(1500);
    expect(await priceOf(client)).toBe(null);
    expect(await onDevice(page)).toContain('"myPrice":55');
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    await expect.poll(() => priceOf(client)).toBe(55);
  });

  for (const [what, trouble] of [
    ['hangs', { silent: '^/$' }], ['is out of order', { error: '^/$' }], ['doesn’t answer to anything any more', { silent: '^/(oldest\\.json)?$' }],
    ['has lost the file', { silent: '^/$', gone: '/oldest' }],
  ] as const) {
    test(`never saves, also when the server ${what} right after “Update”`, async ({ her: { page, client }, site, context }) => {
      test.slow();
      await comesBack(page, client, site, context, CHANGED);
      await expect(page.getByRole('alert')).toContainText(TOO_OLD);
      await site.set({ ...CHANGED, ...trouble });
      await button(page, 'Update').tap();
      // The page hangs, so the worker helps out with the copy: the old version again.
      await expect.poll(() => site.asked(), { timeout: 15_000 }).toContain('/');
      await page.waitForTimeout(9000);
      expect(await isNew(page)).toBe(false);
      expect(await priceOf(client)).toBe(null);
      await site.set(CHANGED);
      // It has heard that already, or it asks again by itself.
      await expect(page.getByRole('alert').filter({ hasText: TOO_OLD })).toBeVisible({ timeout: 35_000 });
      expect(await priceOf(client)).toBe(null);
      await button(page, 'Update').tap();
      await expect.poll(() => isNew(page).catch(() => false), { timeout: 15_000 }).toBe(true);
      await expect.poll(() => priceOf(client), { timeout: 15_000 }).toBe(55);
    });
  }

  for (const [what, trouble] of [
    ['never comes', { silent: '/oldest' }], ['is an error', { error: '/oldest' }], ['is a hotel’s page', { hotel: '/oldest' }],
    ['is a 404', { gone: '/oldest' }], ['stops halfway', { stall: '/oldest' }],
    ['can’t be compared with the newest page', { error: '^/index' }], ['can’t be compared, because that page stops halfway', { stall: '^/index' }],
  ] as const) {
    test(`never saves while the answer ${what}, and Fofa asks again by itself`, async ({ her: { page, client }, site, context }) => {
      test.slow();
      await comesBack(page, client, site, context, { ...CHANGED, ...trouble }, 25);
      // She can look, and type.
      await expect(card(page)).toBeVisible();
      await page.waitForTimeout(8000);
      expect(await priceOf(client)).toBe(null);
      await site.set({ release: 'next', oldest: 50 });
      await expect(page.getByRole('alert').filter({ hasText: TOO_OLD })).toBeVisible({ timeout: 35_000 });
      expect(await priceOf(client)).toBe(null);
    });
  }

  test('a version that isn’t goes on saving as soon as the answer comes, and without that file at once', async ({ her: { page, client }, site }) => {
    test.slow();
    await visit(page, client, site);
    for (const [trouble, sum] of [[{ missing: '/oldest' }, 48], [{ silent: '/oldest' }, 49]] as const) {
      await heard(page, 25);
      await site.set(trouble);
      await page.goto(site.url);
      await card(page).tap();
      await price(page).fill(String(sum));
      await price(page).press('Enter');
      if ('silent' in trouble) {
        await page.waitForTimeout(2000);
        expect(await priceOf(client)).toBe(48);
        await site.set({});
      }
      await expect.poll(() => priceOf(client), { timeout: 35_000 }).toBe(sum);
      await expect(page.getByText(TOO_OLD)).toHaveCount(0);
    }
    expect(await page.evaluate(async () => (await Promise.all((await caches.keys()).map((name) => caches.match('/oldest.json', { cacheName: name })))).filter(Boolean))).toEqual([]);
  });

  test('is noticed when she comes back to Fofa', async ({ her: { page, client }, site }) => {
    await visit(page, client, site);
    await site.set({ release: 'next', oldest: 50 });
    await page.evaluate(() => {
      const { now } = Date;
      Date.now = () => now() + 5 * 60 * 1000;
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    await expect(page.getByRole('alert').filter({ hasText: TOO_OLD })).toBeVisible();
  });

  test('is noticed when the connection comes back, before anything is sent', async ({ her: { page, client }, site, context }) => {
    await visit(page, client, site);
    await card(page).tap();
    await price(page).fill('48');
    await context.setOffline(true);
    await price(page).press('Enter');
    await expect.poll(() => onDevice(page)).toContain('"myPrice":48');
    await heard(page, 25);
    await site.set({ release: 'next', oldest: 50 });
    await context.setOffline(false);
    await expect(page.getByRole('alert').filter({ hasText: TOO_OLD })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await priceOf(client)).toBe(null);
  });

  test('a number that is too high by mistake locks nobody out: there is nothing newer', async ({ her: { page, client }, site }) => {
    await seed(client, 'sample');
    await site.set({ oldest: 5000 });
    // From the network, and then from the copy.
    for (const sum of [48, 49]) {
      await page.goto(site.url);
      await card(page).tap();
      await price(page).fill(String(sum));
      await price(page).press('Enter');
      await expect.poll(() => priceOf(client), { timeout: 8000 }).toBe(sum);
      await expect(page.getByText(TOO_OLD)).toHaveCount(0);
      await copied(page);
    }
    // An older copy asks for the update, and then goes on.
    await site.set({ release: 'next', oldest: 5000 });
    await page.goto(site.url);
    await expect(page.getByRole('alert')).toContainText(TOO_OLD);
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    await card(page).tap();
    await price(page).fill('50');
    await price(page).press('Enter');
    await expect.poll(() => priceOf(client), { timeout: 8000 }).toBe(50);
  });

  test('a release without the file gives the start page there, and no 404: nobody is stopped', async ({ page, site }) => {
    // As vercel.json says, for every address that isn't a file.
    const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: { source: string; destination: string }[] };
    expect(rewrites.find(({ source }) => new RegExp(`^${source}$`).test('/oldest.json'))?.destination).toBe('/index.html');
    await site.set({ missing: '/oldest' });
    await page.goto(site.url);
    expect(await page.evaluate(async () => {
      const answer = await fetch('/oldest.json');
      return [answer.status, (await answer.text()).includes('id="root"')];
    })).toEqual([200, true]);
  });

  test('a number that is too high never gets out: the build refuses it', async ({}, info) => {
    test.skip(info.project.name !== 'phone', 'no browser in it');
    const folder = info.outputPath('public');
    mkdirSync(folder, { recursive: true });
    const build = (oldest: string | null) => {
      if (oldest === null) rmSync(`${folder}/oldest.json`);
      else writeFileSync(`${folder}/oldest.json`, oldest);
      writeFileSync(`${folder}/config.ts`, `import { mergeConfig } from ${JSON.stringify(resolve('node_modules/vite/dist/node/index.js'))};
import config from ${JSON.stringify(resolve('vite.config.ts'))};
export default mergeConfig(config, { root: ${JSON.stringify(resolve('.'))}, publicDir: ${JSON.stringify(folder)}, build: { outDir: ${JSON.stringify(info.outputPath('dist'))} } });`);
      return spawnSync('npx', ['vite', 'build', '--bypass-lock', '--config', `${folder}/config.ts`], { encoding: 'utf8' });
    };
    expect(build('{ "oldest": 1 }').status).toBe(0);
    for (const wrong of ['{ "oldest": 2 }', '{ "oldest": "1" }', '{}', '', null]) {
      const { status, stderr } = build(wrong);
      expect(status, String(wrong)).not.toBe(0);
      expect(stderr).toContain('oldest.json');
    }
  });

  test('keeps the hourly rate and the costs she was typing, over the update', async ({ her: { page, client }, site }) => {
    await visit(page, client, site, '/settings');
    await page.getByLabel('Your hourly rate').fill('14');
    await site.set({ release: 'next', oldest: 50 });
    await page.evaluate(() => { window.dispatchEvent(new Event('online')); });
    await expect(page.getByRole('alert')).toContainText(TOO_OLD);
    await button(page, 'Update').tap();
    await expect.poll(() => isNew(page).catch(() => false)).toBe(true);
    await expect(page.getByLabel('Your hourly rate')).toHaveValue('14,00');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await client.from('settings').select('hourly_rate').single()).data?.hourly_rate).toBe(14);
  });

  test('is never this one, by mistake', () => {
    const version = Number(/VERSION = (\d+)/.exec(readFileSync('src/app/version.ts', 'utf8'))?.[1]);
    expect(JSON.parse(readFileSync('public/oldest.json', 'utf8')).oldest).toBeLessThanOrEqual(version);
  });
});
