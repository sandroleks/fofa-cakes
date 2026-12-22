// Saving through the hooks, over slow, silent and failing connections, on the
// test page in `harness/`: the whole app with the hooks on `window`.
import type { Page, Route } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace } from '../../src/data/workspace';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Ingredient, type ShownCake } from '../../src/domain/types';
import { api, cutOff, onDevice, reconnect, sessionFor } from './device';
import type {} from './harness/main';
import { expect, seed, test } from './session';

const HARNESS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 10}`;
const CAKE = 'Basque cheesecake';
const SAVE = '**/rest/v1/rpc/save_cake';
const INGREDIENTS = '**/rest/v1/ingredients*';
const WAITING = 'Not saved yet. Fofa keeps trying.';
const FAILED = `Couldn’t save your change to ${CAKE}.`;
const LOST = 'Not saved yet. Check your connection and try again.';

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'phone', 'no layout involved');
});

const row = (page: Page, name = CAKE) => page.locator('[data-probe=cake]').filter({ hasText: name });
const notice = (page: Page, text: string) => page.getByText(text);
const stored = async (client: SupabaseClient, name = CAKE) =>
  (await loadWorkspace(client)).cakes.find((cake) => cake.name === name)!;

const later = (ms: number) => async (route: Route) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  await route.continue().catch(() => {});
};
/** The request never arrives, and no answer ever comes. */
const silence = () => {};
/** The request arrives, but its answer is lost. */
const loseReply = async (route: Route) => {
  await route.fetch();
  await route.abort();
};
const abort = (route: Route) => route.abort();

async function ready(page: Page, query = '') {
  await page.goto(`${HARNESS}/${query}`);
  await expect(page.getByText('Can save')).toBeVisible({ timeout: 15_000 });
}

async function open(page: Page, client: SupabaseClient, query = '') {
  await seed(client, 'sample');
  await ready(page, query);
  await expect(row(page)).toBeVisible();
}

/** She closes the app, and opens it again later. */
async function reopen(page: Page): Promise<Page> {
  const context = page.context();
  await page.close();
  const next = await context.newPage();
  await ready(next);
  return next;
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
/** The cake as she sees it now, as an editor or a draft would copy it. */
const copyOfCake = (page: Page): Promise<ShownCake> =>
  page.evaluate((name) => structuredClone(window.fofa.workspace.cakes.find((cake) => cake.name === name)!), CAKE);
const saveCopy = (page: Page, copy: ShownCake) =>
  page.evaluate((cake) => window.fofa.save.cake(cake).then((result) => result.kind), copy);

async function otherPhoneSets(client: SupabaseClient, fields: Record<string, unknown>) {
  const { error } = await client.from('cakes').update(fields).eq('id', (await stored(client)).id);
  expect(error).toBeNull();
}

test('a change shows at once, and a refused one goes back', async ({ her: { page, client } }) => {
  await open(page, client);
  const before = (await row(page).textContent())!;
  await page.route(SAVE, later(1500));
  await change(page, { myPrice: -1 });
  await expect(row(page)).toContainText('-1', { timeout: 500 });
  await expect(notice(page, 'Saving…')).toBeVisible({ timeout: 1000 });
  expect(await outcome(page)).toBe('Couldn’t save. Nothing was changed.');
  await expect(row(page)).toHaveText(before);
  await expect(notice(page, 'Saving…')).toHaveCount(0);
  // The screen heard about it, so the shell stays quiet.
  await expect(notice(page, FAILED)).toHaveCount(0);
});

test('a failure nobody listens to is said by the shell', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.evaluate((name) => {
    const { workspace, save } = window.fofa;
    void save.cake({ ...workspace.cakes.find((cake) => cake.name === name)!, myPrice: -1 });
  }, CAKE);
  await expect(page.getByRole('alert')).toContainText(FAILED);
});

test('a lost reply keeps the new value, and the next change is not refused', async ({ her: { page, client } }) => {
  await open(page, client);
  const { version } = await stored(client);
  await page.route(SAVE, loseReply, { times: 1 });
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  await expect(row(page)).toContainText('48');
  await expect(notice(page, WAITING)).toBeVisible();
  await change(page, { description: 'Second' }, 'second');
  expect(await outcome(page, 'second')).toBe('saved');
  await expect(notice(page, WAITING)).toHaveCount(0);
  await expect(row(page)).toContainText(`48, “Second”, version ${version + 2}`);
  expect(await stored(client)).toMatchObject({ myPrice: 48, description: 'Second', version: version + 2 });
});

test('a request that hangs is given up on, and sent again', async ({ her: { page, client } }) => {
  await open(page, client, '?limit=1500');
  await page.route(SAVE, silence, { times: 1 });
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  await expect(row(page)).toContainText('48');
  await page.getByRole('button', { name: 'Try now' }).click();
  await expect(notice(page, WAITING)).toHaveCount(0);
  expect((await stored(client)).myPrice).toBe(48);
});

test('a change still on its way when she closes the app is sent on the next start', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, silence);
  await change(page, { myPrice: 48 });
  await expect(row(page)).toContainText('48');
  await expect.poll(async () => (await onDevice(page)).includes('"myPrice":48')).toBe(true);
  const next = await reopen(page);
  await expect(row(next)).toContainText('48');
  await expect.poll(async () => (await stored(client)).myPrice).toBe(48);
  await expect(notice(next, WAITING)).toHaveCount(0);
});

test('so are a new ingredient and the new cake that uses it', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(INGREDIENTS, (route) => (route.request().method() === 'POST' ? undefined : route.continue()));
  const butter: Ingredient = {
    id: crypto.randomUUID(), legacyId: null, name: 'Salted butter', price: 9, amount: 1, unit: 'kg',
    note: '', checkedOn: null, deletedAt: null,
  };
  const cake = {
    ...newCake(crypto.randomUUID(), DEFAULT_SETTINGS), name: 'Pound cake',
    lines: [{ ingredientId: butter.id, amount: 200, unit: 'g' as const }],
  };
  await page.evaluate(({ butter, cake }) => {
    void window.fofa.save.ingredient(butter);
    void window.fofa.save.cake(cake);
  }, { butter, cake });
  await expect(row(page, 'Pound cake')).toBeVisible();
  await expect.poll(async () => (await onDevice(page)).includes('Pound cake')).toBe(true);
  const next = await reopen(page);
  await expect(row(next, 'Pound cake')).toBeVisible();
  await expect.poll(async () => (await stored(client, 'Pound cake'))?.lines).toEqual(cake.lines);
});

test('price changed, editor opened during a slow save: no false conflict', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, later(1500));
  await change(page, { myPrice: 48 });
  await expect(row(page)).toContainText('48');
  const copy = await copyOfCake(page);
  expect(copy.after).toBeTruthy();
  expect(await outcome(page)).toBe('saved');
  expect(await saveCopy(page, { ...copy, description: 'From the editor' })).toBe('saved');
  expect(await stored(client)).toMatchObject({ myPrice: 48, description: 'From the editor' });
});

test('the other phone is never overwritten by a copy opened during the wait', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, abort, { times: 1 });
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  const copy = await copyOfCake(page);
  // It gets exactly the version her waiting change would have got.
  await otherPhoneSets(client, { my_price: 55 });
  await page.getByRole('button', { name: 'Try now' }).click();
  await expect(row(page)).toContainText('55');
  expect(await saveCopy(page, { ...copy, description: 'From the copy' })).toBe('changed-elsewhere');
  expect(await stored(client)).toMatchObject({ myPrice: 55 });
  expect((await stored(client)).description).not.toBe('From the copy');
});

for (const [what, fields, otherPhone] of [
  ['refused', { myPrice: -1 }, undefined],
  ['changed elsewhere', { myPrice: 48 }, { my_price: 55 }],
] as const) {
  test(`${what} after a restart: she is told, and her version is kept as a draft`, async ({ her: { page, client, account } }) => {
    await open(page, client);
    await page.route(SAVE, abort);
    await change(page, fields);
    expect(await outcome(page)).toBe('waiting');
    if (otherPhone) await otherPhoneSets(client, otherPhone);
    const next = await reopen(page);
    await expect(next.getByRole('alert')).toContainText(FAILED);
    const left = await onDevice(next);
    expect(left).toContain(`${account.id}/${(await stored(client)).id}`);
    expect(left).toContain(`"myPrice":${fields.myPrice}`);
    await expect(row(next)).not.toContainText(String(fields.myPrice));
  });
}

test('her version of a cake deleted elsewhere can be kept', async ({ her: { page, client } }) => {
  await open(page, client);
  const { id } = await stored(client);
  await client.from('cakes').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  const kinds = await page.evaluate(async (name) => {
    const { workspace, save } = window.fofa;
    const mine = { ...workspace.cakes.find((cake) => cake.name === name)!, myPrice: 48 };
    const first = await save.cake(mine);
    if (first.kind !== 'changed-elsewhere') return [first.kind];
    return [first.kind, first.theirs, (await save.keepMine(first.mine, first.theirs)).kind];
  }, CAKE);
  expect(kinds).toEqual(['changed-elsewhere', null, 'saved']);
  expect(await stored(client)).toMatchObject({ id, myPrice: 48 });
  await expect(row(page)).toContainText('48');
});

test('a refetch during a save does not bring the old value back', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, later(2500));
  await change(page, { myPrice: 48 });
  await expect(row(page)).toContainText('48');
  const refetched = page.waitForResponse('**/rest/v1/cakes*');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await refetched;
  await expect(row(page)).toContainText('48');
  expect(await outcome(page)).toBe('saved');
  await expect(row(page)).toContainText('48');
});

test('delete, Undo and an immediate edit all arrive', async ({ her: { page, client } }) => {
  await open(page, client);
  const cake = await stored(client);
  await page.route('**/rest/v1/**', later(300));
  await page.evaluate((id) => { void window.fofa.save.remove('cakes', id); }, cake.id);
  await expect(row(page)).toHaveCount(0, { timeout: 500 });
  await page.evaluate((id) => { void window.fofa.save.restore('cakes', id); }, cake.id);
  await expect(row(page)).toBeVisible({ timeout: 500 });
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('saved');
  expect(await stored(client)).toMatchObject({ myPrice: 48, version: cake.version + 3 });
});

test('offline nothing new is taken, and after reconnecting a save is made', async ({ her: { page, client }, context }) => {
  await open(page, client);
  await context.setOffline(true);
  await expect(page.getByText('Read only')).toBeVisible();
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe(LOST);
  expect(await onDevice(page)).not.toContain('"myPrice":48');

  await context.setOffline(false);
  await expect(page.getByText('Can save')).toBeVisible();
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('saved');
  expect((await stored(client)).myPrice).toBe(48);
});

test('“Can’t reach Fofa” goes away by itself when the phone claimed to be online all along', async ({ her: { page, client } }) => {
  await open(page, client, '?every=1000');
  await expect.poll(async () => (await onDevice(page)).includes('fofa-cache/')).toBe(true);
  await cutOff(page);
  await page.reload();
  await expect(page.getByText('Can’t reach Fofa right now.')).toBeVisible({ timeout: 20_000 });
  await reconnect(page);
  await expect(page.getByText('Can’t reach Fofa right now.')).toHaveCount(0, { timeout: 20_000 });
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('saved');
});

async function askToSignOut(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  return page.getByRole('dialog');
}

test('signing out with a waiting change asks, and Stay keeps it', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, abort);
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  const sheet = await askToSignOut(page);
  await expect(sheet).toContainText(`You have unsaved changes to ${CAKE}. Sign out and lose them?`);
  await sheet.getByRole('button', { name: 'Stay' }).click();
  await page.unroute(SAVE);
  await page.getByRole('button', { name: 'Try now' }).click();
  await expect.poll(async () => (await stored(client)).myPrice).toBe(48);
});

test('and Sign out discards it', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, abort);
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  const sheet = await askToSignOut(page);
  await sheet.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  expect(await onDevice(page)).not.toContain(CAKE);
  expect((await stored(client)).myPrice).not.toBe(48);
});

test('a waiting change is never sent as whoever signed in next', async ({ her: { page, client, account } }) => {
  await open(page, client);
  await page.route(SAVE, abort);
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  // Another tab signs a second member in. This page hasn't heard yet.
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), await sessionFor(true));
  const sentAs: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(api.url) && request.method() === 'POST' && /save_cake|ingredients/.test(request.url())) {
      sentAs.push(request.url());
    }
  });
  await page.unroute(SAVE);
  await page.getByRole('button', { name: 'Try now' }).click();
  await page.waitForTimeout(1500);
  expect(sentAs).toEqual([]);
  expect((await stored(client)).myPrice).not.toBe(48);
  expect(await onDevice(page)).toContain(`${account.id}/change/`);

  await page.reload();
  await expect(page.getByText('Can save')).toBeVisible();
  await expect(page.locator('[data-probe=cake]')).toHaveCount(0);
  expect(sentAs).toEqual([]);
});

test('when the phone refuses storage, it says to keep the app open', async ({ her: { page, client } }) => {
  await seed(client, 'sample');
  await page.addInitScript(() => { indexedDB.open = () => { throw new Error('No storage here.'); }; });
  await ready(page);
  await page.route(SAVE, later(2000));
  await change(page, { myPrice: 48 });
  await expect(row(page)).toContainText('48');
  await expect(notice(page, 'Keep Fofa open until it’s saved.')).toBeVisible();
  expect(await outcome(page)).toBe('saved');
  await expect(notice(page, 'Keep Fofa open until it’s saved.')).toHaveCount(0);
});

test('costs stay the same objects for cakes that did not change', async ({ her: { page, client } }) => {
  await seed(client, 'sample');
  const { error } = await client.from('cakes')
    .insert({ name: 'Plum cake', type: 'cake', box: 1, energy: 1, delivery: 0, labour_hours: 1, markup: 60 });
  expect(error).toBeNull();
  await ready(page);
  await expect(row(page, 'Plum cake')).toBeVisible();
  await page.evaluate(() => {
    const { workspace } = window.fofa;
    const other = workspace.cakes.find((cake) => cake.name === 'Plum cake')!;
    Object.assign(window, { otherCost: workspace.costOf(other) });
  });
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('saved');
  expect(await page.evaluate(() => {
    const { workspace } = window.fofa;
    const other = workspace.cakes.find((cake) => cake.name === 'Plum cake')!;
    return workspace.costOf(other) === (window as unknown as { otherCost: unknown }).otherCost;
  })).toBe(true);
});
