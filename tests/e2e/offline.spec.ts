import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { connect } from '../helpers/accounts';
import { api, cutOff, EVERYTHING_THERE, expireSession, keepADraft, kept, onDevice, reconnect, sessionFor } from './device';
import { expect, seed, test } from './session';

const CAKE = 'Basque cheesecake';
const OFFLINE = 'You’re offline. You can look things up.';
const UNREACHABLE = 'Can’t reach Fofa right now.';

const cake = (page: Page) => page.getByText(CAKE);
const addButton = (page: Page) => page.getByRole('button', { name: 'Add ingredient' });
const signInButton = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
}

/** Loads her cakes once, so that the device holds them. */
async function visit(page: Page, client: Parameters<typeof seed>[0]) {
  await seed(client, 'sample');
  await page.goto('/');
  await expect(cake(page)).toBeVisible();
  await kept(page, CAKE);
}

/** Reloads, and says how long her cakes took to appear. */
async function startsIn(page: Page, what: string): Promise<number> {
  const started = Date.now();
  await page.reload({ waitUntil: 'commit' });
  await expect(cake(page)).toBeVisible({ timeout: 5000 });
  const took = Date.now() - started;
  console.log(`start, ${what}: ${took} ms`);
  return took;
}

test.describe('the connection', () => {
  // Behaviour, not layout: one screen size is enough. The last test runs on all of them.
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'phone', 'checked on the phone size');
  });

  test('offline, she can still look things up, and saving comes back with the connection', async ({ her: { page, client }, context }) => {
    await visit(page, client);
    await context.setOffline(true);
    await expect(page.getByText(OFFLINE)).toBeVisible();
    await tab(page, 'Pantry').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Pantry' })).toBeVisible();
    await expect(page.getByText(OFFLINE)).toBeVisible();
    await expect(addButton(page)).toBeDisabled();
    await tab(page, 'Cakes').click();
    await expect(cake(page)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText(OFFLINE)).toHaveCount(0);
    await tab(page, 'Pantry').click();
    await expect(addButton(page)).toBeEnabled();
  });

  test('starts within 2 seconds with a valid session and no connection', async ({ her: { page, client } }) => {
    await visit(page, client);
    await cutOff(page);
    expect(await startsIn(page, 'valid session, no connection')).toBeLessThan(2000);
    await expect(page.getByRole('alert').filter({ hasText: UNREACHABLE })).toBeVisible({ timeout: 15_000 });
    await expect(cake(page)).toBeVisible();

    await reconnect(page);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText(UNREACHABLE)).toHaveCount(0);
  });

  test('starts within 2 seconds on a slow connection', async ({ her: { page, client } }) => {
    await visit(page, client);
    await page.route(EVERYTHING_THERE, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 8000));
      await route.continue().catch(() => {});
    });
    expect(await startsIn(page, 'valid session, slow connection')).toBeLessThan(2000);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('starts within 2 seconds with an expired session and no connection, quiet at first, and recovers', async ({ her: { page, client } }) => {
    test.slow();
    await visit(page, client);
    await cutOff(page);
    await expireSession(page);
    expect(await startsIn(page, 'expired session, no connection')).toBeLessThan(2000);
    await expect(page.getByText(OFFLINE)).toHaveCount(0);
    await expect(page.getByText(UNREACHABLE)).toHaveCount(0);
    await expect(signInButton(page)).toHaveCount(0);
    // supabase-js keeps trying for about 25 seconds before it says there's no connection.
    await expect(page.getByText(OFFLINE)).toBeVisible({ timeout: 40_000 });
    await expect(cake(page)).toBeVisible();
    await tab(page, 'Pantry').click();
    await expect(addButton(page)).toBeDisabled();

    await reconnect(page);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(addButton(page)).toBeEnabled({ timeout: 10_000 });
    await expect(page.getByText(OFFLINE)).toHaveCount(0);
  });

  test('starts within 2 seconds with an expired session when the phone says it is offline', async ({ her: { page, client } }) => {
    await visit(page, client);
    await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }));
    await cutOff(page);
    await expireSession(page);
    expect(await startsIn(page, 'expired session, phone offline')).toBeLessThan(2000);
    await expect(page.getByText(OFFLINE)).toBeVisible({ timeout: 5000 });
  });

  test('with an expired session and a good connection, saving is ready without a notice', async ({ her: { page, client } }) => {
    await visit(page, client);
    await expireSession(page);
    expect(await startsIn(page, 'expired session, good connection')).toBeLessThan(2000);
    await cake(page).click();
    await page.getByLabel('What will you charge?').fill('48');
    await page.getByLabel('What will you charge?').press('Enter');
    await expect(page.getByText('Price saved')).toBeVisible({ timeout: 2500 });
    await expect(page.getByText(OFFLINE)).toHaveCount(0);
    await expect(page.getByText(UNREACHABLE)).toHaveCount(0);
  });

  test('a busy sign-in server does not sign her out', async ({ her: { page, client } }) => {
    await visit(page, client);
    await expireSession(page);
    let asked = 0;
    await page.route('**/auth/v1/token*', (route) => {
      asked += 1;
      return route.fulfill({ status: 429, json: { code: 429, msg: 'Too many requests' } });
    });
    await page.reload();
    // supabase-js keeps trying for about 25 seconds before it gives up.
    await expect(page.getByText(OFFLINE)).toBeVisible({ timeout: 40_000 });
    expect(asked).toBeGreaterThan(0);
    await expect(cake(page)).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
    expect(await onDevice(page)).toContain('fofa-cache/');
  });

  test('a member who was removed loses the copy on the device', async ({ her: { page, client, account } }) => {
    await visit(page, client);
    await connect(api, (db) => db.query('delete from private.members where email = $1', [account.email]));
    await page.reload();
    await expect(page.getByRole('alert')).toHaveText('This Fofa is private.');
    await expect(cake(page)).toHaveCount(0);
    await expect.poll(async () => {
      const left = await onDevice(page);
      return left.includes(CAKE) || left.includes('fofa-cache/') || left.includes('fofa-account');
    }).toBe(false);
  });

  test('with no copy on the device it says it can’t reach Fofa', async ({ her: { page, client } }) => {
    await visit(page, client);
    await cutOff(page);
    await page.evaluate(() => new Promise<void>((resolve) => {
      const open = indexedDB.open('keyval-store');
      open.onsuccess = () => {
        const write = open.result.transaction('keyval', 'readwrite');
        write.objectStore('keyval').clear();
        write.oncomplete = () => { open.result.close(); resolve(); };
      };
    }));
    await page.reload();
    await expect(page.getByRole('alert')).toContainText(UNREACHABLE, { timeout: 15_000 });
    await reconnect(page);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(cake(page)).toBeVisible();
  });

  test('a refresh that fails does not lose the copy on the device', async ({ her: { page, client } }) => {
    await visit(page, client);
    await page.route('**/rest/v1/cakes*', (route) => route.abort());
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await expect(page.getByRole('alert').filter({ hasText: UNREACHABLE })).toBeVisible({ timeout: 15_000 });
    await cutOff(page);
    expect(await startsIn(page, 'after a failed refresh')).toBeLessThan(2000);
  });

  for (const connection of ['online', 'offline', 'offline with an expired session'] as const) {
    test(`signing out ${connection} removes her cakes and stays signed out`, async ({ her: { page, client }, context }) => {
      await visit(page, client);
      await openSettings(page);
      if (connection === 'offline') await context.setOffline(true);
      if (connection === 'offline with an expired session') {
        await cutOff(page);
        await expireSession(page);
      }
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(signInButton(page)).toBeVisible({ timeout: 5000 });
      const left = await onDevice(page);
      expect(left).not.toContain(CAKE);
      expect(left).not.toContain('fofa-cache/');
      expect(left).not.toContain('fofa-account');
      expect(left).not.toContain('refresh_token');

      await context.setOffline(false);
      await reconnect(page);
      await page.reload();
      await expect(signInButton(page)).toBeVisible();
      await expect(cake(page)).toHaveCount(0);
    });
  }

  test('asks before signing out loses unsaved changes', async ({ her: { page, client, account } }) => {
    await visit(page, client);
    await keepADraft(page, account.id, 'Lemon cake');
    await openSettings(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('You have unsaved changes to Lemon cake. Sign out and lose them?');
    await sheet.getByRole('button', { name: 'Stay' }).click();
    await expect(sheet).toHaveCount(0);
    expect(await onDevice(page)).toContain('Lemon cake');

    await page.getByRole('button', { name: 'Sign out' }).click();
    await sheet.getByRole('button', { name: 'Sign out' }).click();
    await expect(signInButton(page)).toBeVisible();
    expect(await onDevice(page)).not.toContain('Lemon cake');
  });

  test('a session the server refuses deletes the copy and keeps her unsaved changes', async ({ her: { page, client, account } }) => {
    await visit(page, client);
    await keepADraft(page, account.id, 'Lemon cake');
    await expireSession(page, { refreshToken: 'not-a-real-token' });
    await page.reload();
    await expect(signInButton(page)).toBeVisible();
    const left = await onDevice(page);
    expect(left).not.toContain(CAKE);
    expect(left).not.toContain('fofa-account');
    expect(left).toContain('Lemon cake');
  });

  test('another person on the same device never sees her cakes', async ({ her: { page, client, account } }) => {
    await visit(page, client);
    await keepADraft(page, account.id, 'Lemon cake');
    // Her session disappears without a sign-out, and someone else signs in.
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), await sessionFor(false));
    await page.reload();
    await expect(page.getByRole('alert')).toHaveText('This Fofa is private.');
    await expect(cake(page)).toHaveCount(0);
    const left = await onDevice(page);
    expect(left).not.toContain(CAKE);
    expect(left).not.toContain('fofa-cache/');
    expect(left).toContain('Lemon cake');

    await cutOff(page);
    await page.reload();
    await expect(page.getByRole('alert')).toContainText(UNREACHABLE, { timeout: 15_000 });
    await expect(cake(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(signInButton(page)).toBeVisible();
    await expect(page.getByText('Lemon cake')).toHaveCount(0);
  });

  test('another member on the same device never sees her cakes either', async ({ her: { page, client } }) => {
    await visit(page, client);
    // Her session disappears without a sign-out, and another member signs in.
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), await sessionFor(true));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No cakes yet' })).toBeVisible();
    await expect(cake(page)).toHaveCount(0);
    // Her copy is gone, and theirs (with no cakes) is written.
    await expect.poll(async () => {
      const all = await onDevice(page);
      return all.includes('fofa-cache/') && !all.includes(CAKE);
    }).toBe(true);

    await cutOff(page);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No cakes yet' })).toBeVisible();
    await expect(cake(page)).toHaveCount(0);
  });

  test('a member-less session leaves nothing behind', async ({ page }) => {
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), await sessionFor(false));
    await page.goto('/');
    await expect(page.getByRole('alert')).toHaveText('This Fofa is private.');
    await page.waitForTimeout(500);
    const left = await onDevice(page);
    expect(left).not.toContain('fofa-cache/');
    expect(left).not.toContain('fofa-account');
  });
});

test('the offline notice fits the screen and passes the accessibility check', async ({ her: { page, client }, context }) => {
  await visit(page, client);
  await context.setOffline(true);
  await expect(page.getByText(OFFLINE)).toBeVisible();
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
});
