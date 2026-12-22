// Saving through the hooks, over slow and failing connections.
import type { Page, Route } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace } from '../../src/data/workspace';
import { expect, seed, test } from './session';
import type {} from './harness/harness';

const CAKE = 'Basque cheesecake';
const SAVE = '**/rest/v1/rpc/save_cake';

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'phone', 'no layout involved');
});

const row = (page: Page) => page.getByRole('listitem').filter({ hasText: CAKE });
const stored = async (client: SupabaseClient) => (await loadWorkspace(client)).cakes.find((cake) => cake.name === CAKE)!;
const later = (work: (route: Route) => Promise<void>, ms: number) => async (route: Route) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  await work(route);
};

async function open(page: Page, client: SupabaseClient) {
  await seed(client, 'sample');
  await page.goto('/tests/e2e/harness/harness.html');
  await expect(page.getByText('Can save')).toBeVisible();
  await expect(row(page)).toBeVisible();
}

/** Starts a change to the cake without waiting. Read the outcome with `outcome`. */
function change(page: Page, fields: Record<string, unknown>, name = 'result') {
  return page.evaluate(({ fields, name, cake }) => {
    const { workspace, save, explain } = window.fofa;
    const found = workspace.cakes.find((item) => item.name === cake)!;
    Object.assign(window, {
      [name]: save.cake({ ...found, ...fields }).then((result) => result.kind, (problem) => explain(problem)),
    });
  }, { fields, name, cake: CAKE });
}
const outcome = (page: Page, name = 'result') =>
  page.evaluate((name) => (window as unknown as Record<string, Promise<string>>)[name], name);

test('a change shows at once, and goes back with a clear message when the connection fails', async ({ her: { page, client } }) => {
  await open(page, client);
  const before = (await row(page).textContent())!;
  await page.route(SAVE, later((route) => route.abort(), 1500));
  await change(page, { myPrice: 48 });
  await expect(row(page)).toContainText('48', { timeout: 500 });
  expect(await outcome(page)).toBe('Not saved yet. Check your connection and try again.');
  await expect(row(page)).toHaveText(before);
  expect((await stored(client)).myPrice).not.toBe(48);
});

test('a change the database refuses goes back and says nothing was changed', async ({ her: { page, client } }) => {
  await open(page, client);
  const before = (await row(page).textContent())!;
  await change(page, { myPrice: -1 });
  expect(await outcome(page)).toBe('Couldn’t save. Nothing was changed.');
  await expect(row(page)).toHaveText(before);
});

test('two quick changes to one cake both arrive, on a slow connection', async ({ her: { page, client } }) => {
  await open(page, client);
  const { version } = await stored(client);
  await page.route(SAVE, later((route) => route.continue(), 1000));
  await change(page, { myPrice: 48 }, 'first');
  await expect(row(page)).toContainText('48');
  await change(page, { onMenu: true }, 'second');
  await expect(row(page)).toContainText('48, on menu', { timeout: 500 });
  expect(await outcome(page, 'first')).toBe('saved');
  expect(await outcome(page, 'second')).toBe('saved');
  expect(await stored(client)).toMatchObject({ myPrice: 48, onMenu: true, version: version + 2 });
  await expect(row(page)).toContainText(`version ${version + 2}`);
});

test('a refetch during a save does not bring the old value back', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, later((route) => route.continue(), 2500));
  await change(page, { myPrice: 48 });
  const refetched = page.waitForResponse('**/rest/v1/cakes*');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await refetched;
  await expect(row(page)).toContainText('48');
  expect(await outcome(page)).toBe('saved');
  await expect(row(page)).toContainText('48');
});

test('a cake changed on another phone shows that version', async ({ her: { page, client } }) => {
  await open(page, client);
  const cake = await stored(client);
  const { error } = await client.from('cakes').update({ my_price: 55 }).eq('id', cake.id);
  expect(error).toBeNull();
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('changed-elsewhere');
  await expect(row(page)).toContainText('55');
});

test('delete, Undo and an immediate edit all arrive', async ({ her: { page, client } }) => {
  await open(page, client);
  const cake = await stored(client);
  await page.route('**/rest/v1/**', later((route) => route.continue(), 300));
  await page.evaluate((id) => {
    Object.assign(window, { removed: window.fofa.save.remove('cakes', id) });
  }, cake.id);
  await expect(row(page)).toHaveCount(0, { timeout: 500 });
  await page.evaluate((id) => {
    Object.assign(window, { restored: window.fofa.save.restore('cakes', id) });
  }, cake.id);
  await expect(row(page)).toBeVisible({ timeout: 500 });
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('saved');
  expect(await stored(client)).toMatchObject({ myPrice: 48, version: cake.version + 3 });
});

test('offline nothing is sent, and the app says it is read only', async ({ her: { page, client }, context }) => {
  await open(page, client);
  let sent = 0;
  page.on('request', (request) => { if (request.url().includes('save_cake')) sent += 1; });
  await context.setOffline(true);
  await expect(page.getByText('Read only')).toBeVisible();
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('Not saved yet. Check your connection and try again.');
  expect(sent).toBe(0);
});

test('costs stay the same objects for cakes that did not change', async ({ her: { page, client } }) => {
  await open(page, client);
  const { error } = await client.from('cakes')
    .insert({ name: 'Plum cake', type: 'cake', box: 1, energy: 1, delivery: 0, labour_hours: 1, markup: 60 });
  expect(error).toBeNull();
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: 'Plum cake' })).toBeVisible();
  await page.evaluate((name) => {
    const { workspace } = window.fofa;
    const other = workspace.cakes.find((cake) => cake.name !== name)!;
    Object.assign(window, { otherId: other.id, otherCost: workspace.costOf(other) });
  }, CAKE);
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('saved');
  expect(await page.evaluate(() => {
    const { otherId, otherCost } = window as unknown as { otherId: string; otherCost: unknown };
    const { workspace } = window.fofa;
    return workspace.costOf(workspace.cakes.find((cake) => cake.id === otherId)!) === otherCost;
  })).toBe(true);
});
