import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { createAccount, localApi } from '../helpers/accounts';
import { expect, seed, test } from './session';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const tab = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });

/** Nothing sticks out sideways, and axe finds nothing. */
async function checkPage(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

test('signed out: the name and Google sign-in, without navigation', async ({ page }) => {
  await page.goto('/');
  await expect(heading(page, 'Fofa')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(nav(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await checkPage(page);
});

for (const [where, address] of [
  ['the query', '/?error=server_error&error_code=unexpected_failure&error_description=Nope'],
  ['the fragment', '/#error=access_denied&error_description=Nope'],
] as const) {
  test(`a sign-in error in ${where} is explained and removed from the address`, async ({ page }) => {
    await page.goto(address);
    await expect(page.getByRole('alert')).toHaveText('Couldn’t sign you in. Try again.');
    await expect.poll(() => new URL(page.url()).href).toBe(new URL('/', page.url()).href);
    await checkPage(page);
  });
}

test('signed in: three pages in the navigation, and back returns', async ({ her: { page, client } }) => {
  await seed(client, 'sample');
  await page.goto('/');
  await expect(heading(page, 'Cakes')).toBeVisible();
  await expect(page.getByText('Basque cheesecake')).toBeVisible();
  await expect(nav(page).getByRole('link')).toHaveText(['Cakes', 'Pantry', 'Menu']);
  await expect(tab(page, 'Cakes')).toHaveAttribute('aria-current', 'page');
  await checkPage(page);

  for (const [name, path] of [['Pantry', '/pantry'], ['Menu', '/menu'], ['Cakes', '/']] as const) {
    await tab(page, name).click();
    await expect(page).toHaveURL(path);
    await expect(heading(page, name)).toBeVisible();
    await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).locator('[aria-current]')).toHaveCount(1);
    await checkPage(page);
  }

  await page.goBack();
  await expect(heading(page, 'Menu')).toBeVisible();
  await page.goBack();
  await expect(heading(page, 'Pantry')).toBeVisible();
});

test('settings opens from each main page, says who she is and signs her out', async ({ her: { page, account } }) => {
  for (const [path, name] of [['/', 'Cakes'], ['/pantry', 'Pantry'], ['/menu', 'Menu']] as const) {
    await page.goto(path);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(heading(page, 'Settings')).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(heading(page, name)).toBeVisible();
  }

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByText(`Signed in as ${account.email}`)).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('settings opened directly goes back to Cakes', async ({ her: { page } }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL('/');
  await expect(heading(page, 'Cakes')).toBeVisible();
});

test('an address opens its page, and an unknown one says so', async ({ her: { page } }) => {
  await page.goto('/pantry');
  await expect(heading(page, 'Pantry')).toBeVisible();

  await page.goto('/nowhere');
  await expect(heading(page, 'This page doesn’t exist.')).toBeVisible();
  await checkPage(page);
  await page.getByRole('main').getByRole('link', { name: 'Cakes' }).click();
  await expect(page).toHaveURL('/');
  await expect(heading(page, 'Cakes')).toBeVisible();
});

test('someone who is not a member is told it is private', async ({ page }) => {
  const api = localApi();
  let stored: [string, string] | undefined;
  await createAccount(api, { member: false }, {
    auth: {
      autoRefreshToken: false,
      storage: { getItem: () => null, setItem: (key, value) => { stored = [key, value]; }, removeItem: () => {} },
    },
  });
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), stored!);
  await page.goto('/pantry');
  await expect(page.getByRole('alert')).toHaveText('This Fofa is private.');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(nav(page)).toHaveCount(0);
  await checkPage(page);
});

test('without the database it says so, and trying again works', async ({ her: { page } }) => {
  await page.route('**/rest/v1/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Can’t reach Fofa right now.');
  await checkPage(page);
  await page.unroute('**/rest/v1/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(heading(page, 'Cakes')).toBeVisible();
  await expect(page.getByText('No cakes in your account yet.')).toBeVisible();
});

test('a failed refresh after moving keeps the cakes and says so', async ({ her: { page, client } }) => {
  await seed(client, 'sample');
  await page.goto('/');
  await expect(page.getByText('Basque cheesecake')).toBeVisible();
  // The move and its own check succeed; refreshing the list afterwards doesn't.
  let reads = 0;
  await page.route('**/rest/v1/cakes*', (route) => ((reads += 1) === 1 ? route.continue() : route.abort()));
  await page.getByLabel('Or choose a backup file').setInputFiles({
    name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ingredients: [{ id: 'x', name: 'Salt', price: 1, amount: 1, unit: 'kg' }], recipes: [] })),
  });
  await page.getByRole('button', { name: 'Move to my account' }).click();
  // supabase-js tries a failed read again for some seconds before giving up.
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t refresh your cakes.' }))
    .toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Basque cheesecake')).toBeVisible();
});

test('a move carries on, and keeps its result, while she looks at another page', async ({ her: { page } }) => {
  let finish = () => {};
  const held = new Promise<void>((done) => { finish = done; });
  await page.route('**/rest/v1/rpc/import_legacy', async (route) => { await held; await route.continue(); });
  await page.goto('/');
  await page.getByLabel('Or choose a backup file').setInputFiles({
    name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ingredients: [{ id: 'x', name: 'Salt', price: 1, amount: 1, unit: 'kg' }], recipes: [] })),
  });
  await page.getByRole('button', { name: 'Move to my account' }).click();
  await tab(page, 'Pantry').click();
  await tab(page, 'Cakes').click();
  await expect(page.getByRole('button', { name: 'Moving…' })).toBeDisabled();
  finish();
  await expect(page.getByText('Everything moved and matches.')).toBeVisible();
  await tab(page, 'Menu').click();
  await tab(page, 'Cakes').click();
  await expect(page.getByText('Everything moved and matches.')).toBeVisible();
});
