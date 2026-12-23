// Saving through the hooks, over slow, silent and failing connections, on the
// test page in `harness/`: the whole app with the hooks on `window`.
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page, Route } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Ingredient, type ShownCake } from '../../src/domain/types';
import { inDatabase, killable } from './browser';
import { api, cutOff, onDevice, reconnect, sessionFor } from './device';
import type {} from './harness/main';
import { expect, seed, needsChromium, test, stepGone } from './session';

const HARNESS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 10}`;
const CAKE = 'Basque cheesecake';
const SAVE = '**/rest/v1/rpc/save_cake';
const INGREDIENTS = '**/rest/v1/ingredients*';
const WAITING = 'Not saved yet. Fofa keeps trying.';
const FAILED = `Couldn’t save your change to ${CAKE}.`;

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'phone' && !info.title.includes('fits the screen'), 'no layout involved');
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
/** Requests wait until the gate opens, and then all go through. */
async function hold(where: Page | BrowserContext, url: string) {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  await where.route(url, async (route) => {
    await opened;
    await route.continue().catch(() => {});
  });
  return { open };
}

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
    const { workspace, save } = window.fofa;
    const found = workspace.cakes.find((item) => item.name === cake)!;
    Object.assign(window, {
      [name]: save.cake({ ...found, ...fields }).then((result) => result.kind),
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
  expect(await outcome(page)).toBe('refused');
  await expect(row(page)).toHaveText(before);
  await expect(notice(page, 'Saving…')).toHaveCount(0);
});

test('a price and a tap on a switch straight after are both saved, on a slow phone', async ({ her: { page, client } }) => {
  await open(page, client, `?cake=${encodeURIComponent(CAKE)}`);
  const before = await stored(client);
  needsChromium(page);
  const cpu = await page.context().newCDPSession(page);
  await cpu.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const gate = await hold(page, SAVE);
  const price = page.getByLabel('My price');
  const menu = page.getByRole('switch', { name: 'On the menu' });
  await price.tap();
  await price.fill('48');
  // One tap: leaving the field saves the price, and the tap itself the switch.
  await menu.tap();
  await expect(menu).toHaveAttribute('aria-checked', String(!before.onMenu));
  await expect(row(page)).toContainText('48');
  gate.open();
  await expect.poll(async () => (await stored(client)).version).toBe(before.version + 2);
  expect(await stored(client)).toMatchObject({ myPrice: 48, onMenu: !before.onMenu });
  await expect(row(page)).toContainText(`version ${before.version + 2}`);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(price).toHaveValue('48');
});

test('a failure stays on screen until she closes it, and leads to her version', async ({ her: { page, client, account } }) => {
  await open(page, client);
  // A screen that waits for the answer and ignores it.
  await change(page, { myPrice: -1 });
  await outcome(page);
  await expect(page.getByRole('alert')).toContainText(FAILED);
  // Longer than any toast.
  await page.waitForTimeout(11_000);
  await expect(page.getByRole('alert')).toContainText(FAILED);
  await page.getByRole('button', { name: 'Look at it' }).tap();
  const { id } = await stored(client);
  await expect(page).toHaveURL(new RegExp(`/cakes/${id}/edit$`));
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await onDevice(page)).toContain(`${account.id}/${id}/`);
});

test('a price on its way, and switches tapped on top: she is asked about the price, and the switch is saved', async ({ her: { page, client } }) => {
  await open(page, client);
  await otherPhoneSets(client, { on_menu: false });
  await page.reload();
  await expect(row(page)).toBeVisible();
  await expect.poll(async () => (await copyOfCake(page)).onMenu).toBe(false);
  const gate = await hold(page, SAVE);
  const now = await stored(client);
  await saveCake(client, { ...now, myPrice: 80 });
  await page.evaluate(async (name) => {
    const cake = () => window.fofa.workspace.cakes.find((item) => item.name === name)!;
    const drawn = () => new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve)); });
    void window.fofa.save.price(cake(), 70);
    await drawn();
    for (let tap = 0; tap < 3; tap += 1) {
      void window.fofa.save.menu(cake(), { onMenu: !cake().onMenu });
      await drawn();
    }
  }, CAKE);
  gate.open();
  await expect(page.getByRole('dialog', { name: 'Which price is right?' })).toBeVisible();
  await expect.poll(async () => stored(client)).toMatchObject({ myPrice: 80, onMenu: true });
  await page.getByRole('button', { name: /My price: 70/ }).tap();
  await expect.poll(async () => stored(client)).toMatchObject({ myPrice: 70, onMenu: true });
});

test('price and weight changed, and the cake deleted on the other device: one question, and all of it comes back', async ({ her: { page, client } }) => {
  await open(page, client);
  const gate = await hold(page, SAVE);
  const { id } = await stored(client);
  await otherPhoneSets(client, { deleted_at: new Date().toISOString() });
  await page.evaluate((name) => {
    const cake = window.fofa.workspace.cakes.find((item) => item.name === name)!;
    void window.fofa.save.price(cake, 70);
    void window.fofa.save.menu(cake, { weightLabel: '2 kg' });
  }, CAKE);
  gate.open();
  const question = page.getByRole('dialog', { name: 'This cake was deleted on another device' });
  await expect(question).toContainText('with your price, 70,00 €, and what you changed for the menu.');
  await question.getByRole('button', { name: 'Bring it back' }).tap();
  await expect.poll(async () => stored(client)).toMatchObject({ id, myPrice: 70, weightLabel: '2 kg' });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a price that wasn’t saved is no longer reported once it is stored after all', async ({ her: { page, client } }) => {
  await open(page, client);
  await page.route(SAVE, (route) => route.fulfill({
    status: 400, contentType: 'application/json', body: JSON.stringify({ code: '23514', message: 'check' }),
  }), { times: 1 });
  expect(await page.evaluate((name) => {
    const { workspace, save } = window.fofa;
    return save.price(workspace.cakes.find((cake) => cake.name === name)!, 66).then((result) => result.kind);
  }, CAKE)).toBe('refused');
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();
  const come = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  // Another price: it still tells her something.
  await otherPhoneSets(client, { my_price: 70 });
  await come();
  await expect(row(page)).toContainText('70');
  await expect(alert).toBeVisible();
  await otherPhoneSets(client, { my_price: 66 });
  await come();
  await expect(row(page)).toContainText('66');
  await expect(alert).toHaveCount(0);
  await page.reload();
  await expect(row(page)).toContainText('66');
  await expect(alert).toHaveCount(0);
  // And its draft is gone too: only the mark of it is left.
  expect(await inDatabase(page, 'fofa-drafts', 'drafts')).not.toContain('"cake"');
});

test('a screen that takes its problems is told, and once she has left it the shell says it', async ({ her: { page, client } }) => {
  await open(page, client, `?takes&cake=${encodeURIComponent(CAKE)}`);
  const price = page.getByLabel('My price');
  await price.fill('-1');
  await price.press('Tab');
  await expect(page.getByText('The screen heard: refused')).toBeVisible();
  await expect(notice(page, FAILED)).toHaveCount(0);

  const gate = await hold(page, SAVE);
  await price.fill('-2');
  await price.press('Tab');
  // By keyboard: a notice may lie over the test page's button.
  await page.getByRole('button', { name: 'Leave this cake' }).press('Enter');
  await expect(price).toHaveCount(0);
  gate.open();
  await expect(page.getByRole('alert')).toContainText(FAILED);
});

test('a waiting price does not overwrite a newer one, and she can still choose hers', async ({ her: { page, client } }) => {
  await open(page, client);
  const flour = (await loadWorkspace(client)).ingredients[0]!;
  const price = async () => (await loadWorkspace(client)).ingredients.find((item) => item.id === flour.id)!.price;
  await page.route(INGREDIENTS, abort);
  expect(await page.evaluate((item) => window.fofa.save.ingredient(item).then((result) => result.kind),
    { ...flour, price: 0.99 })).toBe('waiting');
  expect((await client.from('ingredients').update({ price: 1.29 }).eq('id', flour.id)).error).toBeNull();
  await page.unroute(INGREDIENTS);
  await page.getByRole('button', { name: 'Try now' }).tap();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(/is now 1,29\s€, changed on another device\. Yours was 0,99\s€\./);
  expect(await price()).toBe(1.29);
  await alert.getByRole('button', { name: 'Use mine' }).tap();
  await expect(alert).toHaveCount(0);
  await expect.poll(price).toBe(0.99);
});

/** A price change that is only on the phone, and all tabs closed. */
async function leftOnThePhone(page: Page, client: SupabaseClient) {
  await open(page, client);
  await page.route(SAVE, abort);
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  await page.close();
}

test('two tabs send a change that was left on the phone once', async ({ her: { page, client }, context }) => {
  await leftOnThePhone(page, client);
  const before = await stored(client);
  let sent = 0;
  context.on('request', (request) => { if (request.url().includes('save_cake') && request.method() === 'POST') sent += 1; });
  // Held until both tabs show the change, so that both have it to send.
  const gate = await hold(context, SAVE);
  const tabs = [await context.newPage(), await context.newPage()];
  for (const tab of tabs) {
    await ready(tab);
    await expect(row(tab)).toContainText('48');
  }
  await expect.poll(() => sent).toBe(1);
  gate.open();
  for (const tab of tabs) await expect(row(tab)).toContainText(`version ${before.version + 1}`);
  expect(sent).toBe(1);
  expect(await stored(client)).toMatchObject({ myPrice: 48, version: before.version + 1 });
});

test('changes that can’t be read are said, count when signing out, and are sent once they can', async ({ her: { page, client }, context }) => {
  await leftOnThePhone(page, client);
  const next = await context.newPage();
  await next.addInitScript(() => {
    const { open } = IDBFactory.prototype;
    // The database with her changes never answers, until the test says so.
    IDBFactory.prototype.open = function (name, version) {
      return name === 'fofa-outbox' && !('fixed' in window) ? ({} as IDBOpenDBRequest) : open.call(this, name, version);
    };
  });
  await ready(next, '?every=1000');
  const unread = next.getByText('Couldn’t read the changes kept on this phone.');
  await expect(unread).toBeVisible();
  await next.getByRole('button', { name: 'Close' }).tap();
  await expect(unread).toHaveCount(0);
  const sheet = await askToSignOut(next);
  await expect(sheet).toContainText('You have unsaved changes to something this phone couldn’t read.');
  await sheet.getByRole('button', { name: 'Stay' }).click();
  // Said once is enough. It goes on trying by itself.
  await expect(unread).toHaveCount(0);
  await next.evaluate(() => { Object.assign(window, { fixed: true }); });
  await expect.poll(async () => (await stored(client)).myPrice, { timeout: 15_000 }).toBe(48);
});

for (const [how, closes] of [['open', false], ['closed', true]] as const) {
  test(`signing out asks about a change that waits in another tab, ${how}, and Stay saves it`, async ({ her: { page, client }, context }) => {
    await open(page, client);
    const other = await context.newPage();
    await ready(other);
    await other.route(SAVE, abort);
    await change(other, { myPrice: 48 });
    expect(await outcome(other)).toBe('waiting');
    if (closes) await other.close();
    const sheet = await askToSignOut(page);
    await expect(sheet).toContainText(`You have unsaved changes to ${CAKE}. Sign out and lose them?`);
    await sheet.getByRole('button', { name: 'Stay' }).click();
    await expect.poll(async () => (await stored(client)).myPrice).toBe(48);
  });
}

test('coming back to the app picks up what a closed tab left behind', async ({ her: { page, client }, context }) => {
  await open(page, client);
  const other = await context.newPage();
  await ready(other);
  await other.route(SAVE, abort);
  await change(other, { myPrice: 48 });
  expect(await outcome(other)).toBe('waiting');
  await other.close();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await expect(row(page)).toContainText('48');
  await expect.poll(async () => (await stored(client)).myPrice).toBe(48);
});

test('one message at a time: a failure, then what is waiting, then the connection', async ({ her: { page, client }, context }) => {
  await open(page, client);
  const bars = page.locator('[class*=notices] > *');
  await change(page, { myPrice: -1 });
  await outcome(page);
  await page.route(INGREDIENTS, abort);
  const flour = (await loadWorkspace(client)).ingredients[0]!;
  await page.evaluate((item) => window.fofa.save.ingredient(item), { ...flour, price: 0.99 });
  await context.setOffline(true);
  await expect(bars).toHaveCount(1);
  await expect(bars).toContainText(FAILED);
  await bars.getByRole('button', { name: 'Close' }).tap();
  await expect(bars).toHaveCount(1);
  await expect(bars).toContainText(WAITING);
  await page.unroute(INGREDIENTS);
  // It is sent as soon as the connection is back, and nothing is left to say.
  await context.setOffline(false);
  await expect(bars).toHaveCount(0);
});

test('the longest question fits the screen, in a quarter of it at most', async ({ her: { page, client } }) => {
  await seed(client, 'sample');
  const item: Ingredient = {
    id: crypto.randomUUID(), legacyId: null, name: 'Cream cheese Philadelphia Original 300 g', price: 3.49, amount: 300, unit: 'g',
    note: '', checkedOn: null, deletedAt: null,
  };
  const { error } = await client.from('ingredients').insert({ id: item.id, name: item.name, price: 3.49, amount: 300, unit: 'g' });
  expect(error).toBeNull();
  await ready(page);
  await page.route(INGREDIENTS, abort);
  await page.evaluate((mine) => window.fofa.save.ingredient(mine), { ...item, price: 12.99, amount: 1500, note: 'From the wholesaler' });
  await client.from('ingredients').update({ price: 11.49, amount: 1200, note: 'From the market' }).eq('id', item.id);
  await page.unroute(INGREDIENTS);
  await page.getByRole('button', { name: 'Try now' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(/Now: price 11,49\s€, package 1200 g and 1 more\. Yours: price 12,99\s€, package 1500 g and 1 more\./);
  const [height, inside, screen] = await alert.evaluate((bar) => [bar.getBoundingClientRect().height, bar.scrollHeight - bar.clientHeight, innerHeight]);
  expect(height).toBeLessThanOrEqual(screen! / 4);
  expect(inside).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).include('[role=alert]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
});

test('the message about a problem fits the screen and passes the accessibility check', async ({ her: { page, client } }) => {
  await open(page, client);
  await change(page, { myPrice: -1 });
  await outcome(page);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(FAILED);
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  for (const name of ['Look at it', 'Close']) {
    const box = (await alert.getByRole('button', { name }).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  const { violations } = await new AxeBuilder({ page }).include('[role=alert]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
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
  const cancelled = page.waitForEvent('requestfailed', (request) => request.url().includes('save_cake'));
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  expect((await cancelled).failure()?.errorText).toMatch(/ABORTED|cancelled/);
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

test('her price on a cake deleted elsewhere can be kept', async ({ her: { page, client } }) => {
  await open(page, client);
  const { id } = await stored(client);
  await client.from('cakes').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  const kinds = await page.evaluate(async (name) => {
    const { workspace, save } = window.fofa;
    const first = await save.price(workspace.cakes.find((cake) => cake.name === name)!, 48);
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

test('without a connection a change is taken, kept, and saved after reconnecting', async ({ her: { page, client }, context }) => {
  await open(page, client);
  await context.setOffline(true);
  await expect(page.getByText('Read only')).toBeVisible();
  await change(page, { myPrice: 48 });
  expect(await outcome(page)).toBe('waiting');
  await expect(row(page)).toContainText('48');
  await expect(notice(page, WAITING)).toBeVisible();
  expect((await stored(client)).myPrice).not.toBe(48);

  await context.setOffline(false);
  await expect(page.getByText('Can save')).toBeVisible();
  await expect.poll(async () => (await stored(client)).myPrice).toBe(48);
  await expect(notice(page, WAITING)).toHaveCount(0);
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

test('what another tab stores while she signs out goes too', async ({ her: { page, client, account } }) => {
  await open(page, client);
  // After the first clearing, and before signing out is done.
  await page.route('**/auth/v1/logout*', async (route) => {
    await page.evaluate((id) => new Promise<void>((resolve) => {
      localStorage.setItem(`fofa-outbox/${id}/late`, 'Late');
      localStorage.setItem(`fofa-typed/${id}/late`, 'Late');
      const open = indexedDB.open('fofa-outbox');
      open.onsuccess = () => {
        const write = open.result.transaction('changes', 'readwrite');
        write.objectStore('changes').put('Late', `${id}/change/late`);
        write.oncomplete = () => { open.result.close(); resolve(); };
      };
    }), account.id);
    await route.continue();
  });
  await page.getByRole('button', { name: 'Settings' }).click();
  const loggedOut = page.waitForResponse('**/auth/v1/logout*');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await loggedOut;
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect.poll(async () => (await onDevice(page)).includes('Late')).toBe(false);
});

test.describe('a recipe she is entering', () => {
  const RECIPE = ['Honey cake', '"tinCm":23', '"amount":350', '"amount":75'];

  /** A new cake with a name, a tin and two ingredients, the last amount still open. */
  async function enter(page: Page, home = '') {
    await page.goto(`${home}/cakes/new`);
    const name = page.getByRole('textbox', { name: 'Cake', exact: true });
    await name.fill('');
    await name.pressSequentially('Honey cake');
    const tin = page.getByLabel(/tin/i).first();
    await tin.fill('');
    await tin.pressSequentially('23');
    const search = page.getByRole('combobox', { name: 'Add an ingredient' });
    for (const [text, amount] of [['flour', '350'], ['sugar', '7']] as const) {
      await search.fill(text);
      await search.press('Enter');
      const field = page.getByRole('textbox', { name: /^Amount of/ });
      await expect(field).toBeFocused();
      await field.pressSequentially(amount);
      if (text === 'flour') await field.press('Enter');
    }
  }
  async function hasAll(page: Page, last = '7 g') {
    await expect(page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue('Honey cake');
    await expect(page.getByLabel(/tin/i).first()).toHaveValue('23');
    const rows = page.getByRole('list', { name: 'Recipe' }).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('350 g');
    await expect(rows.last()).toContainText(last);
  }

  test('is whole when the browser is killed at the last letter', async ({ her: { page, client } }, info) => {
    await seed(client, 'sample');
    await page.goto('/');
    const start = await killable(page, info.outputPath('browser'));
    const home = new URL(page.url()).origin;
    const first = await start();
    try {
      await first.page.goto(home);
      await expect(first.page.getByText(CAKE).first()).toBeVisible();
      await enter(first.page, home);
      // Nothing may depend on a pause after the last letter: from here on, none ends.
      await first.page.evaluate(() => { Object.assign(window, { setTimeout: () => 0 }); });
      await first.page.getByRole('textbox', { name: /^Amount of/ }).pressSequentially('5');
      await expect.poll(async () => {
        const kept = await inDatabase(first.page, 'fofa-drafts', 'drafts');
        return RECIPE.filter((part) => !kept.includes(part));
      }).toEqual([]);
    } finally {
      await first.kill();
    }
    const second = await start();
    try {
      await second.page.goto(`${home}/cakes/new`);
      await second.page.getByRole('button', { name: 'Continue' }).click();
      await hasAll(second.page, '75 g');
    } finally {
      await second.kill();
    }
  });

  test('is kept while she types without a pause, when the browser is killed in the middle', async ({ her: { page, client } }, info) => {
    await seed(client, 'sample');
    await page.goto('/');
    const home = new URL(page.url()).origin;
    const start = await killable(page, info.outputPath('browser'));
    const first = await start();
    let typing: Promise<unknown> = Promise.resolve();
    try {
      await first.page.goto(`${home}/cakes/new`);
      const name = first.page.getByRole('textbox', { name: 'Cake', exact: true });
      await name.fill('');
      // Far longer than this test: she doesn't pause once.
      typing = name.pressSequentially('honey cake with walnuts '.repeat(100), { delay: 50 }).catch(() => {});
      await expect.poll(() => inDatabase(first.page, 'fofa-drafts', 'drafts')).toContain('honey cake with walnuts honey');
    } finally {
      await first.kill();
      await typing;
    }
    const second = await start();
    try {
      await second.page.goto(`${home}/cakes/new`);
      await second.page.getByRole('button', { name: 'Continue' }).click();
      await expect(second.page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue(/^honey cake with walnuts honey/);
    } finally {
      await second.kill();
    }
  });

  test('stays in the list with an emptied field, new or stored, and opens as she left it', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await enter(page);
    const hours = page.getByLabel('Your hours');
    await page.getByRole('button', { name: /^Costs for this cake/ }).press('Enter');
    await hours.fill('');
    await page.goto('/');
    const cards = page.getByRole('main').getByRole('listitem');
    await expect(cards.filter({ hasText: 'Honey cake' })).toContainText('Unsaved changes');

    const { id } = await stored(client);
    await page.goto(`/cakes/${id}/edit`);
    await expect(page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue(CAKE);
    await page.getByRole('textbox', { name: 'Cake', exact: true }).fill('Basque, but better');
    await page.getByRole('button', { name: /^Costs for this cake/ }).press('Enter');
    await hours.fill('');
    await page.goto('/');
    await expect(cards.filter({ hasText: CAKE })).toContainText('Unsaved changes');
    await page.goto(`/cakes/${id}/edit`);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue('Basque, but better');

    await page.goto('/cakes/new');
    await page.getByRole('button', { name: 'Continue' }).click();
    await hasAll(page);
  });

  test('is whole after a reload at the last letter, and signing out right then names it', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await enter(page);
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Sign out' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('You have unsaved changes to Honey cake. Sign out and lose them?');
    await sheet.getByRole('button', { name: 'Stay' }).click();
    // A closing sheet takes its step out of the history, and that would cancel the next page.
    await expect.poll(() => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0)).toBe(0);
    await page.goto('/cakes/new');
    await page.getByRole('button', { name: 'Continue' }).click();
    await hasAll(page);

    await page.goto('/settings');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await sheet.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect.poll(async () => (await onDevice(page)).includes('Honey cake')).toBe(false);
  });
});

test('her hourly rate is never written over one this phone hasn’t heard of', async ({ her: { page, client } }) => {
  await open(page, client);
  const { settings } = await loadWorkspace(client);
  expect((await client.from('settings').update({ hourly_rate: 15, box: 3 }).neq('hourly_rate', 0)).error).toBeNull();
  expect(await page.evaluate(({ mine, from }) => window.fofa.save.settings(mine, from).then((result) => result.kind),
    { mine: { ...settings, hourlyRate: 20 }, from: settings })).toBe('refused');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(/The hourly rate is now 15,00\s€, changed on another device\. Yours was 20,00\s€\./);
  expect((await loadWorkspace(client)).settings.hourlyRate).toBe(15);
  await alert.getByRole('button', { name: 'Use mine' }).tap();
  await expect(alert).toHaveCount(0);
  await expect.poll(async () => (await loadWorkspace(client)).settings).toEqual({ ...settings, hourlyRate: 20, box: 3 });
});

test('the price of an ingredient is never written over one this phone hasn’t heard of, also not by Undo', async ({ her: { page, client } }) => {
  await open(page, client);
  const flour = (await loadWorkspace(client)).ingredients[0]!;
  const price = async () => (await loadWorkspace(client)).ingredients.find((item) => item.id === flour.id)!.price;
  const mine = { ...flour, price: 0.99 };
  const saveOver = (item: Ingredient, from: Ingredient) => page.evaluate(({ item, from }) =>
    window.fofa.save.ingredient(item, from).then((result) => result.kind), { item, from });
  // Shown at once, while the database is still being asked.
  const gate = await hold(page, INGREDIENTS);
  const saving = saveOver(mine, flour);
  await expect.poll(() => page.evaluate((id) => window.fofa.workspace.ingredient(id)!.price, flour.id)).toBe(0.99);
  gate.open();
  expect(await saving).toBe('saved');

  expect((await client.from('ingredients').update({ price: 1.29, note: 'Mill' }).eq('id', flour.id)).error).toBeNull();
  expect(await saveOver(flour, mine)).toBe('refused');
  expect(await price()).toBe(1.29);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(/is now 1,29\s€, changed on another device/);
  await alert.getByRole('button', { name: 'Use mine' }).tap();
  await expect.poll(price).toBe(flour.price);
  expect((await loadWorkspace(client)).ingredients.find((item) => item.id === flour.id)!.note).toBe('Mill');
});

test.describe('a price', () => {
  const FIELD = `?price&cake=${encodeURIComponent(CAKE)}&every=1000`;
  const field = (page: Page) => page.getByLabel('Her price');
  // The app's own panels.
  const unfinished = (page: Page) => page.getByRole('dialog', { name: 'Not finished' });
  const question = (page: Page) => page.getByRole('dialog', { name: 'Which price is right?' });

  /** With 65 as the price, and the field open. */
  async function openPrice(page: Page, client: SupabaseClient) {
    await seed(client, 'sample');
    await otherPhoneSets(client, { my_price: 65 });
    await ready(page, FIELD);
    await expect(field(page)).toHaveValue('65');
    return (await stored(client)).version;
  }
  const type = async (page: Page, text: string) => {
    await field(page).tap();
    await field(page).fill('');
    await field(page).pressSequentially(text);
  };

  for (const [how, leave] of [
    ['a reload', async (page: Page) => { await page.reload(); return page; }],
    ['a closed tab', async (page: Page) => {
      const next = await page.context().newPage();
      await page.close();
      return next;
    }],
  ] as const) {
    test(`half typed survives ${how}, is not sent by itself, and is asked about`, async ({ her: { page, client } }) => {
      const version = await openPrice(page, client);
      await type(page, '7');
      const next = await leave(page);
      await ready(next, FIELD);
      await expect(unfinished(next)).toContainText(`You were typing 7,00 € for ${CAKE}.`);
      await expect(field(next)).toHaveValue('65');
      expect(await stored(client)).toMatchObject({ myPrice: 65, version });
      // She meant 75.
      await unfinished(next).getByRole('button', { name: 'Close' }).press('Enter');
      await type(next, '75');
      await expect(unfinished(next)).toHaveCount(0);
      await field(next).press('Tab');
      await expect.poll(async () => (await stored(client)).myPrice).toBe(75);
      await ready(next, FIELD);
      await expect(field(next)).toHaveValue('75');
      await expect(unfinished(next)).toHaveCount(0);
    });
  }

  test('half typed survives when the whole browser is killed', async ({ her: { page, client } }, info) => {
    await openPrice(page, client);
    const start = await killable(page, info.outputPath('browser'));
    const first = await start();
    try {
      await ready(first.page, FIELD);
      await first.page.getByLabel('Her price').fill('');
      await first.page.getByLabel('Her price').pressSequentially('75');
      await expect.poll(() => inDatabase(first.page, 'fofa-typed', 'typed')).toContain('"price":75');
    } finally {
      await first.kill();
    }
    const second = await start();
    try {
      await ready(second.page, FIELD);
      await expect(unfinished(second.page)).toContainText(`You were typing 75,00 € for ${CAKE}.`);
      expect((await stored(client)).myPrice).toBe(65);
    } finally {
      await second.kill();
    }
  });

  test('going to another page of Fofa finishes it, once, without a question', async ({ her: { page, client } }) => {
    const version = await openPrice(page, client);
    await type(page, '75');
    await page.getByRole('button', { name: 'Leave this cake' }).evaluate((button: HTMLElement) => button.click());
    await expect(field(page)).toHaveCount(0);
    await expect(unfinished(page)).toHaveCount(0);
    await expect.poll(async () => stored(client)).toMatchObject({ myPrice: 75, version: version + 1 });
    await expect(row(page)).toContainText(`version ${version + 1}`);
    await expect(unfinished(page)).toHaveCount(0);
  });

  test('what can’t be read any more is said at the start, once', async ({ her: { page, client, account } }) => {
    await openPrice(page, client);
    await page.evaluate((id) => localStorage.setItem(`fofa-typed/${id}/x`, '{"cake":'), account.id);
    await page.reload();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Couldn’t read a price you were typing.');
    await alert.getByRole('button', { name: 'Close' }).tap();
    await expect(alert).toHaveCount(0);
    // A recipe too.
    await page.evaluate((id) => localStorage.setItem(`fofa-drafts/${id}/x/edit`, '{"cake":'), account.id);
    await page.reload();
    await expect(alert).toContainText('Couldn’t read a recipe you were entering.');
    await alert.getByRole('button', { name: 'Close' }).tap();
    await expect(alert).toHaveCount(0);
    await page.reload();
    await expect(field(page)).toHaveValue('65');
    await expect(alert).toHaveCount(0);
  });

  test('on a phone that refuses all storage, typing says to keep Fofa open', async ({ her: { page, client } }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => { throw new Error('No storage here.'); };
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('fofa-') && this === localStorage) throw new Error('No storage here.');
        setItem.call(this, key, value);
      };
    });
    await openPrice(page, client);
    // This notice lies over the field of the test page.
    await page.getByRole('status').getByRole('button', { name: 'Close' }).tap();
    await type(page, '7');
    await expect(page.getByText('Keep Fofa open until you’re done.')).toBeVisible();
  });

  test('half typed is dropped, or used, when she says so', async ({ her: { page, client } }) => {
    await openPrice(page, client);
    await type(page, '7');
    await page.reload();
    await unfinished(page).getByRole('button', { name: 'Leave it' }).press('Enter');
    await expect(unfinished(page)).toHaveCount(0);
    await type(page, '8');
    await stepGone(page);
    await page.reload();
    await unfinished(page).getByRole('button', { name: 'Use 8,00 €' }).press('Enter');
    await expect(unfinished(page)).toHaveCount(0);
    await expect.poll(async () => (await stored(client)).myPrice).toBe(8);
  });

  test('done, and the page gone in the same moment: saved once at the next start', async ({ her: { page, client } }) => {
    const version = await openPrice(page, client);
    await page.evaluate((name) => {
      // The last moment there is. A write to IndexedDB that begins here is lost.
      window.addEventListener('pagehide', () => {
        const { workspace, save } = window.fofa;
        void save.price(workspace.cakes.find((cake) => cake.name === name)!, 75);
      });
    }, CAKE);
    await page.reload();
    await expect.poll(async () => (await stored(client)).myPrice).toBe(75);
    await expect(row(page)).toContainText('75');
    await page.reload();
    await expect(row(page)).toContainText(`version ${version + 1}`);
    expect((await stored(client)).version).toBe(version + 1);
  });

  test('the signal goes in the middle: she finishes it, and it is saved later, also after a restart', async ({ her: { page, client }, context }) => {
    const version = await openPrice(page, client);
    await expect.poll(async () => (await onDevice(page)).includes(CAKE)).toBe(true);
    await type(page, '7');
    await cutOff(page);
    await context.setOffline(true);
    await expect(page.getByText('Read only')).toBeVisible();
    await field(page).pressSequentially('5');
    await field(page).press('Tab');
    await expect(row(page)).toContainText('75');
    expect(await stored(client)).toMatchObject({ myPrice: 65, version });
    await context.setOffline(false);
    // The app itself loads again, but not her data.
    await page.reload();
    await expect(row(page)).toContainText('75');
    await reconnect(page);
    await expect.poll(async () => stored(client)).toMatchObject({ myPrice: 75, version: version + 1 });
  });

  test('going to another app does not finish it', async ({ her: { page, client } }) => {
    const version = await openPrice(page, client);
    await type(page, '7');
    // What a browser does then: the field stays the active element.
    await field(page).evaluate((input) => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await field(page).pressSequentially('5');
    await field(page).press('Tab');
    await expect.poll(async () => stored(client)).toMatchObject({ myPrice: 75, version: version + 1 });
  });

  test('changed on both devices: the question is there again after a restart, until it is answered', async ({ her: { page, client } }) => {
    await openPrice(page, client);
    await type(page, '75');
    await otherPhoneSets(client, { my_price: 70, description: 'Theirs' });
    await field(page).press('Tab');
    await expect(question(page)).toContainText('My price: 75,00 €');
    await expect(question(page)).toContainText('Other device: 70,00 €');
    await page.reload();
    await expect(question(page)).toContainText('My price: 75,00 €');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await question(page).getByRole('button', { name: 'My price' }).press('Enter');
    await expect(question(page)).toHaveCount(0);
    await expect.poll(async () => stored(client)).toMatchObject({ myPrice: 75, description: 'Theirs' });
    await ready(page, FIELD);
    await expect(field(page)).toHaveValue('75');
    await expect(question(page)).toHaveCount(0);
  });

  test('Undo asks instead of overwriting a newer price from the other device', async ({ her: { page, client } }) => {
    await openPrice(page, client);
    await type(page, '75');
    await field(page).press('Tab');
    const undo = page.getByRole('button', { name: 'Undo price' });
    await expect(undo).toBeVisible();
    await otherPhoneSets(client, { my_price: 70 });
    await undo.press('Enter');
    await expect(question(page)).toContainText('My price: 65,00 €');
    expect((await stored(client)).myPrice).toBe(70);
    await question(page).getByRole('button', { name: 'Other device: 70' }).press('Enter');
    await expect(question(page)).toHaveCount(0);
    await expect(field(page)).toHaveValue('70');
    expect((await stored(client)).myPrice).toBe(70);
  });

  test('signing out asks about one that is half typed, and removes it', async ({ her: { page, client } }) => {
    await openPrice(page, client);
    await type(page, '7');
    await page.reload();
    await unfinished(page).getByRole('button', { name: 'Close' }).press('Enter');
    await expect(unfinished(page)).toHaveCount(0);
    const sheet = await askToSignOut(page);
    await expect(sheet).toContainText(`You have unsaved changes to ${CAKE}. Sign out and lose them?`);
    await sheet.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect.poll(async () => (await onDevice(page)).includes(CAKE)).toBe(false);
    expect((await stored(client)).myPrice).toBe(65);
  });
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
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new Error('No storage here.'); };
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('fofa-') && this === localStorage) throw new Error('No storage here.');
      setItem.call(this, key, value);
    };
  });
  await ready(page);
  // Nothing is on its way, so there is nothing to keep it open for.
  const unread = notice(page, 'Couldn’t read the changes kept on this phone.');
  await expect(unread).toBeVisible();
  await expect(notice(page, 'Keep Fofa open until it’s saved.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).tap();
  await page.route(SAVE, later(2000));
  await change(page, { myPrice: 48 });
  await expect(row(page)).toContainText('48');
  await expect(notice(page, 'Keep Fofa open until it’s saved.')).toBeVisible();
  expect(await outcome(page)).toBe('saved');
  await expect(notice(page, 'Keep Fofa open until it’s saved.')).toHaveCount(0);
  await expect(unread).toHaveCount(0);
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
