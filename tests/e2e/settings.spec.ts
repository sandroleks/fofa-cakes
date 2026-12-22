// Settings: her usual costs, and a copy of everything that really comes back.
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace, type Workspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { eur } from '../../src/domain/format';
import { copyOf } from '../../src/import/backup';
import { SAMPLE } from '../../src/import/sample';
import { createAccount } from '../helpers/accounts';
import { api, cutOff, keepADraft, kept, onDevice, reconnect } from './device';
import { expect, seed, test } from './session';

const CAKE = 'Basque cheesecake';
const IMPORT = '**/rest/v1/rpc/import_legacy';

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const rate = (page: Page) => page.getByLabel('Your hourly rate');
const saveCopy = (page: Page) => main(page).getByRole('button', { name: /^Save a copy/ });
const file = (page: Page) => page.getByLabel('Restore from a copy');
const settle = (page: Page) => page.waitForTimeout(400);
const settingsOf = async (client: SupabaseClient) => (await loadWorkspace(client)).settings;

/** What she sees of each cake and ingredient, and what each cake costs. Ids are new in another account. */
function whatSheSees({ settings, ingredients, cakes }: Workspace) {
  const byId = new Map(ingredients.map((item) => [item.id, item]));
  const bare = ({ id: _id, legacyId: _old, ...rest }: Workspace['ingredients'][number]) => rest;
  return {
    settings,
    ingredients: ingredients.map(bare),
    cakes: cakes.map(({ id: _id, legacyId: _old, version: _version, ...cake }) => {
      const { total, price, suggestedPrice, keep, problems } = costCake(cake, (id) => byId.get(id), settings);
      return {
        ...cake, cost: { total, price, suggestedPrice, keep, problems: problems.length },
        lines: cake.lines.map(({ ingredientId, ...line }) => ({ ...line, ingredient: bare(byId.get(ingredientId!)!) })),
      };
    }),
  };
}

/** Another cake with the recipe of the first. */
async function addCake(client: SupabaseClient, name: string, more: object = {}) {
  const { cakes: [first] } = await loadWorkspace(client);
  const { data, error } = await client.from('cakes').insert({
    name, type: 'cake', box: 2, energy: 1.1, delivery: 4, labour_hours: 1.75, markup: 45, position: 9, ...more,
  }).select('id').single();
  if (error) throw error;
  await client.from('cake_ingredients').insert(first!.lines.map((line, index) => ({
    cake_id: data.id, ingredient_id: line.ingredientId, amount: line.amount! / 3, unit: line.unit, position: index + 1,
  })));
}

/** On a phone of her own: another account, signed in when the app loads. */
async function another(page: Page): Promise<{ page: Page; client: SupabaseClient }> {
  const stored: [string, string][] = [];
  const { client } = await createAccount(api, { member: true }, {
    auth: {
      autoRefreshToken: false,
      storage: { getItem: (key) => stored.find(([name]) => name === key)?.[1] ?? null, setItem: (key, value) => { stored.push([key, value]); }, removeItem: () => {} },
    },
  });
  const context = await page.context().browser()!.newContext({ viewport: page.viewportSize(), hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const own = await context.newPage();
  await own.addInitScript(([key, value]) => localStorage.setItem(key!, value!), stored.findLast(([key]) => key.endsWith('-auth-token'))!);
  return { page: own, client };
}

const choose = (page: Page, text: string, name = 'fofa-2026-12-22.json') =>
  file(page).setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
const sampleCopy = (exportedAt = '2026-12-22T10:00:00.000Z') => JSON.stringify({ ...SAMPLE, app: 'Fofa', version: 2, exportedAt });

async function checkPage(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

test('settings, the list of new prices, and a copy to restore fit and are accessible', async ({ her: { page, client } }) => {
  await page.goto('/settings');
  await expect(rate(page)).toHaveValue('12,00');
  await expect(file(page)).toBeEnabled();
  await checkPage(page);
  await choose(page, sampleCopy());
  await expect(dialog(page)).toContainText('1 cake and 8 ingredients');
  await checkPage(page);
  await button(page, 'Close').click();
  await seed(client, 'sample');
  await settle(page);
  await page.reload();
  await expect(main(page)).toContainText('Your account already has cakes, so a copy can’t be restored here.');
  await checkPage(page);
  await rate(page).fill('15');
  await button(page, 'Save').click();
  await expect(dialog(page)).toContainText(CAKE);
  await checkPage(page);
});

test.describe('her usual costs', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  test('are used by the next new cake, and not by the ones she has', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await button(page, 'Settings').tap();
    await expect(button(page, 'Save')).toHaveCount(0);
    await page.getByLabel('Box').fill('2,75');
    await page.getByLabel('Markup').fill('80');
    await button(page, 'Save').tap();
    await expect(page.getByText('Usual costs saved')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => settingsOf(client)).toMatchObject({ hourlyRate: 12, box: 2.75, energy: 0.8, markup: 80 });
    expect((await loadWorkspace(client)).cakes[0]).toMatchObject({ box: 1.5, markup: 60 });

    await page.goBack();
    await page.getByRole('link', { name: 'Add cake' }).tap();
    await page.getByRole('button', { name: /^Costs for this cake/ }).tap();
    await expect(page.getByLabel('Box')).toHaveValue('2,75');
    await expect(page.getByLabel('Markup')).toHaveValue('80');
  });

  test('another hourly rate changes the cakes she has, lists them, and can be undone', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCake(client, 'My price', { my_price: 30 });
    await addCake(client, 'No hours', { labour_hours: 0 });
    const before = await loadWorkspace(client);
    const priceAt = (name: string, hourlyRate: number) => {
      const cake = before.cakes.find((item) => item.name === name)!;
      return costCake(cake, (id) => before.ingredients.find((item) => item.id === id), { hourlyRate });
    };
    await page.goto('/settings');
    await rate(page).fill('15,5');
    await button(page, 'Save').tap();
    const list = page.getByRole('dialog', { name: 'Your hourly rate saved' });
    await expect(list).toContainText(`${eur(priceAt(CAKE, 12).price)} → ${eur(priceAt(CAKE, 15.5).price)}`);
    await expect(list).toContainText('My price');
    await expect(list).not.toContainText('No hours');
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(15.5);
    await settle(page);
    await button(page, 'Undo').tap();
    await expect(rate(page)).toHaveValue('12,00');
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(12);
  });

  test('by keyboard: Enter saves, and the list stays until she has read it', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await rate(page).tap();
    await page.keyboard.type('15');
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toContainText(CAKE);
    await settle(page);
    await expect(dialog(page)).toBeVisible();
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(15);
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveCount(0);
  });

  const RATE_THERE = 'The hourly rate is now 15,00 €, changed on another device. Yours was 20,00 €.';
  /** Another device changes something, and this phone doesn't hear of it. */
  const elsewhere = async (client: SupabaseClient, change: object) =>
    expect((await client.from('settings').update(change).gte('hourly_rate', 0)).error).toBeNull();

  test('a rate that another device changed is never written over: she is asked, on Save', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await expect(rate(page)).toHaveValue('12,00');
    await rate(page).fill('20');
    await elsewhere(client, { hourly_rate: 15, box: 9 });
    await button(page, 'Save').tap();
    await expect(page.getByRole('alert').filter({ hasText: RATE_THERE })).toBeVisible();
    // The list said "saved" for a moment. It doesn't stand in the way of the question.
    await expect(dialog(page)).toHaveCount(0);
    expect(await settingsOf(client)).toMatchObject({ hourlyRate: 15, box: 9 });
    await expect(rate(page)).toHaveValue('15,00');
    await settle(page);
    await button(page, 'Use mine').tap();
    await expect.poll(() => settingsOf(client)).toMatchObject({ hourlyRate: 20, box: 9 });
    await expect(rate(page)).toHaveValue('20,00');
  });

  test('and on Undo', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await rate(page).fill('20');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(20);
    await elsewhere(client, { hourly_rate: 15 });
    await settle(page);
    await button(page, 'Undo').tap();
    await expect(page.getByRole('alert')).toContainText('The hourly rate is now 15,00 €, changed on another device. Yours was 12,00 €.');
    expect((await settingsOf(client)).hourlyRate).toBe(15);
  });

  test('what only the other device changed stays, and two saves in a row ask nothing', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await page.getByLabel('Box').fill('2');
    await elsewhere(client, { hourly_rate: 15 });
    await button(page, 'Save').tap();
    await expect.poll(() => settingsOf(client)).toMatchObject({ hourlyRate: 15, box: 2 });
    await expect(rate(page)).toHaveValue('15,00');
    for (const [typed, stored] of [['16', 16], ['17', 17]] as const) {
      await rate(page).fill(typed);
      await button(page, 'Save').tap();
      await settle(page);
      await button(page, 'Done').tap();
      await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(stored);
      await settle(page);
    }
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('something that isn’t a cost is explained, and not saved', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await rate(page).fill('a lot');
    await page.getByLabel('Markup').fill('');
    await button(page, 'Save').tap();
    await expect(rate(page)).toBeFocused();
    await expect(main(page)).toContainText('Enter a rate like 12,00.');
    await expect(main(page)).toContainText('Enter 0 or more.');
    expect(await settingsOf(client)).toMatchObject({ hourlyRate: 12, markup: 60 });
    await expect(dialog(page)).toHaveCount(0);
  });

  test('leaving without saving is said, and Undo brings back what she typed', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await button(page, 'Settings').tap();
    await rate(page).fill('14');
    await page.goBack();
    await expect(page.getByText('Your new costs weren’t saved')).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(rate(page)).toHaveValue('14,00');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(14);
    // Saved, so leaving says nothing.
    await settle(page);
    await button(page, 'Done').tap();
    await button(page, 'Back').tap();
    await expect(h1(page, 'Cakes')).toBeVisible();
    await expect(page.getByText('weren’t saved')).toHaveCount(0);
  });

  test('without a connection they can be read, and a copy still be saved', async ({ her: { page, client }, context }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await expect(rate(page)).toBeEditable();
    await context.setOffline(true);
    await expect(rate(page)).not.toBeEditable();
    await expect(rate(page)).toHaveValue('12,00');
    const download = page.waitForEvent('download');
    await saveCopy(page).tap();
    expect(await readFile(await (await download).path(), 'utf8')).toContain(CAKE);
  });
});

test.describe('a copy of her data', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  test('saved here and restored in a second, empty account, everything is the same', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCake(client, 'Торт “Лимонний” 🍋', { my_price: 48.5, tin_cm: null, on_menu: true, description: 'Fresh' });
    await client.from('settings').update({ hourly_rate: 13.37, menu_title: 'Bolos' }).gte('hourly_rate', 0);
    await page.goto('/settings');
    await expect(rate(page)).toHaveValue('13,37');
    const waiting = page.waitForEvent('download');
    await saveCopy(page).tap();
    const download = await waiting;
    const today = new Date();
    const two = (value: number) => String(value).padStart(2, '0');
    expect(download.suggestedFilename()).toBe(`fofa-${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}.json`);
    await expect(saveCopy(page)).toContainText(`Last copy: ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(today)}`);
    const text = await readFile(await download.path(), 'utf8');

    const other = await another(page);
    await other.page.goto('/settings');
    await choose(other.page, text);
    await expect(dialog(other.page)).toContainText('2 cakes and 8 ingredients');
    await settle(other.page);
    await button(other.page, 'Restore').tap();
    await expect(dialog(other.page)).toContainText('Your 2 cakes are back, and every price is the same.');
    expect(whatSheSees(await loadWorkspace(other.client))).toEqual(whatSheSees(await loadWorkspace(client)));

    // The two lists on the screen say the same, too.
    await button(other.page, 'See your cakes').tap();
    await expect(h1(other.page, 'Cakes')).toBeVisible();
    await page.goto('/');
    await expect(main(page).getByRole('listitem')).toHaveCount(2);
    const shown = await main(page).getByRole('listitem').allTextContents();
    await expect(main(other.page).getByRole('listitem')).toHaveText(shown);
    // And it can't be restored over them.
    await button(other.page, 'Settings').tap();
    await expect(file(other.page)).toHaveCount(0);
    await other.page.context().close();
  });

  test('a file that isn’t a copy changes nothing, and the right one can follow', async ({ her: { page, client } }) => {
    await page.goto('/settings');
    for (const text of ['hello', '{"a":1}', sampleCopy().slice(0, 900), '{"ingredients":[],"recipes":[]}']) {
      await choose(page, text, 'notes.json');
      await expect(main(page).getByRole('alert')).toContainText('This file isn’t a copy from Fofa.');
    }
    await expect(dialog(page)).toHaveCount(0);
    expect((await loadWorkspace(client)).ingredients).toEqual([]);
    await choose(page, sampleCopy());
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    await expect(dialog(page)).toContainText('Saved on 22 December 2026');
  });

  test('a lost answer: she tries again, and nothing is there twice', async ({ her: { page, client } }) => {
    await page.goto('/settings');
    await page.route(IMPORT, async (route) => { await route.fetch(); await route.abort(); });
    await choose(page, sampleCopy());
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(dialog(page).getByRole('alert')).toContainText('Couldn’t finish. Check your connection and try again. Nothing is added twice.');
    await page.unroute(IMPORT);
    await button(page, 'Try again').tap();
    await expect(dialog(page)).toContainText('Your cake is back, and its price is the same.');
    const { cakes, ingredients } = await loadWorkspace(client);
    expect([cakes.length, ingredients.length]).toEqual([1, 8]);
  });

  test('she added a cake on another device meanwhile: nothing is mixed', async ({ her: { page, client } }) => {
    await page.goto('/settings');
    await choose(page, sampleCopy());
    await client.from('ingredients').insert({ name: 'Flour', price: 1, amount: 1, unit: 'kg' });
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(dialog(page).getByRole('alert')).toContainText('Your account already has cakes or ingredients, so nothing was restored.');
    expect((await loadWorkspace(client)).cakes).toEqual([]);
  });

  test('whatever isn’t as in the copy is listed, never hidden', async ({ her: { page } }) => {
    await page.goto('/settings');
    await choose(page, sampleCopy());
    // As if the database had changed something on the way.
    await page.route('**/rest/v1/cakes?select=*%2C*', async (route) => {
      const answer = await route.fetch();
      const rows = await answer.json() as { my_price: number | null }[];
      await route.fulfill({ response: answer, json: rows.map((row) => ({ ...row, my_price: 1 })) });
    });
    await settle(page);
    await button(page, 'Restore').tap();
    const sheet = page.getByRole('dialog', { name: 'Please check these' });
    await expect(sheet).toContainText('Your cakes are back, but these differ from the copy:');
    await expect(sheet).toContainText('Basque cheesecake is different: price.');
    await expect(sheet).toContainText('Basque cheesecake doesn’t cost the same as before.');
    await expect(sheet).not.toContainText('every price is the same');
  });

  test('she closes the panel while it restores: a message tells her when it’s done', async ({ her: { page } }) => {
    await page.goto('/settings');
    await choose(page, sampleCopy());
    let finish = () => {};
    const held = new Promise<void>((done) => { finish = done; });
    await page.route(IMPORT, async (route) => { await held; await route.continue(); });
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(button(page, 'Restoring…')).toBeDisabled();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    finish();
    await expect(page.getByText('Your cake is back, and its price is the same.')).toBeVisible();
    await expect(main(page)).toContainText('Your account already has cakes, so a copy can’t be restored here.');
  });

  test('says what isn’t in the copy', async ({ her: { page, client, account } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await expect(main(page)).toContainText(CAKE);
    await keepADraft(page, account.id, 'Lemon cake');
    await page.goto('/settings');
    await expect(main(page)).toContainText('Not in the copy: your unsaved changes to Lemon cake.');
  });

  test('after a month without one, a quiet line under her cakes offers it', async ({ her: { page, client, account } }) => {
    const reminder = main(page).getByText(/^You haven’t saved a copy|^Your last copy/);
    await seed(client, 'sample');
    await page.goto('/');
    await expect(main(page)).toContainText(CAKE);
    await expect(reminder).toHaveCount(0);
    // As if she had begun a month ago.
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const note = (value: object) => page.evaluate(([key, text]) => localStorage.setItem(key!, text!), [`fofa-copy/${account.id}`, JSON.stringify(value)]);
    await note({ since: daysAgo(32) });
    await page.reload();
    await expect(reminder).toContainText('You haven’t saved a copy of your cakes yet.');
    await note({ since: daysAgo(90), last: daysAgo(20) });
    await page.reload();
    await expect(main(page)).toContainText(CAKE);
    await expect(reminder).toHaveCount(0);
    await note({ since: daysAgo(90), last: daysAgo(40) });
    await page.reload();
    await expect(reminder).toContainText('Your last copy is from');
    const download = page.waitForEvent('download');
    await button(page, 'Save a copy').tap();
    expect((await download).suggestedFilename()).toMatch(/^fofa-\d{4}-\d\d-\d\d\.json$/);
    await expect(reminder).toHaveCount(0);
  });

  test('what Settings saves is what the check in the code reads', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    const waiting = page.waitForEvent('download');
    await saveCopy(page).tap();
    const text = await readFile(await (await waiting).path(), 'utf8');
    const { exportedAt } = JSON.parse(text) as { exportedAt: string };
    expect(text).toBe(copyOf(await loadWorkspace(client), exportedAt).text);
  });
});

test.describe('signing out', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  test('with an unfinished cake asks first', async ({ her: { page, client, account } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await kept(page, CAKE);
    await keepADraft(page, account.id, 'Lemon cake');
    await button(page, 'Settings').tap();
    await expect(main(page)).toContainText(`Signed in as ${account.email}`);
    await button(page, 'Sign out').tap();
    await expect(dialog(page)).toContainText('You have unsaved changes to Lemon cake. Sign out and lose them?');
    await settle(page);
    await button(page, 'Stay').tap();
    await expect(dialog(page)).toHaveCount(0);
    expect(await onDevice(page)).toContain('Lemon cake');
  });
});

test('when Fofa can’t be reached, restoring says so and works afterwards', async ({ her: { page, client } }, info) => {
  test.skip(info.project.name !== 'phone', 'the same on every size');
  await page.goto('/settings');
  await choose(page, sampleCopy());
  await settle(page);
  await cutOff(page);
  await button(page, 'Restore').tap();
  await expect(dialog(page).getByRole('alert')).toContainText('Couldn’t finish.', { timeout: 20_000 });
  await reconnect(page);
  await button(page, 'Try again').tap();
  await expect(dialog(page)).toContainText('Your cake is back');
  expect((await loadWorkspace(client)).cakes).toHaveLength(1);
});
