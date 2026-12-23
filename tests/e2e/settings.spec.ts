// Settings: her usual costs, and a copy of everything that really comes back.
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace, type Workspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { eur } from '../../src/domain/format';
import { copyOf, readCopy, toBackup } from '../../src/import/backup';
import { parseLegacy } from '../../src/import/legacy';
import { SAMPLE } from '../../src/import/sample';
import { createAccount } from '../helpers/accounts';
import { api, cutOff, keepADraft, kept, onDevice, reconnect } from './device';
import { inDatabase, killable } from './browser';
import { expect, needsChromium, seed, test, stepGone } from './session';

const CAKE = 'Basque cheesecake';
const CONTENT = 'Cakes, ingredients and costs. Nothing deleted or unfinished.';
const day = (date: Date) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(date);
/** As messages name a copy: with its time, and without the year if it is this one. */
const moment = (date: Date) => `${date.getFullYear() === new Date().getFullYear() ? day(date).replace(/ \d{4}$/, '') : day(date)}, ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(date)}`;
const SAMPLE_TIME = moment(new Date('2026-12-22T10:00:00.000Z'));
const MAY_MISS = 'Changes from another device may be missing.';
const BACK = `Your cake from the copy of ${SAMPLE_TIME}, is back, and its price is the same.`;
const ONLY_EMPTY = 'A copy can only be restored into an empty account.';
const IMPORT = '**/rest/v1/rpc/import_legacy';

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const rate = (page: Page) => page.getByLabel('Your hourly rate');
const saveCopy = (page: Page) => main(page).getByRole('button', { name: /^Save a copy/ });
const file = (page: Page) => page.getByLabel('Restore from a copy');
// Only what `android` says can be shared. Safari's engine can on a computer too, and then nothing is downloaded.
test.beforeEach(({ context }) => context.addInitScript(() => {
  for (const name of ['share', 'canShare'] as const) delete (Navigator.prototype as Partial<Navigator>)[name];
}));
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

const choose = (page: Page, text: string, name = 'fofa-2026-12-22.txt') =>
  file(page).setInputFiles({ name, mimeType: name.endsWith('.txt') ? 'text/plain' : 'application/json', buffer: Buffer.from(text) });
/** The example cake as a copy from Fofa. */
function sampleCopy(change: (all: Workspace) => Workspace = (all) => all): Promise<string> {
  const { settings, ingredients, cakes } = parseLegacy(JSON.stringify(SAMPLE));
  return toBackup(change({
    settings,
    ingredients: ingredients.map((item) => ({ ...item, id: item.legacyId, deletedAt: null })),
    cakes: cakes.map((cake) => ({
      ...cake, id: cake.legacyId, version: 1,
      lines: cake.lines.map(({ ingredientLegacyId, ...line }) => ({ ...line, ingredientId: ingredientLegacyId })),
    })),
  }), '2026-12-22T10:00:00.000Z');
}

/**
 * Sharing as Chrome on Android does it: `canShare` says yes to any file, but a .json is refused; each
 * call needs a tap of its own, and none may still be open; and it succeeds as soon as she picks an
 * app, whatever becomes of the file then. `ends`: what she does with the sheet.
 */
async function android(page: Page, ends: 'picks an app' | 'cancels' | 'nothing' | 'refused' = 'picks an app') {
  await page.addInitScript((ends) => {
    const shared: { name: string; type: string; text: string }[] = [];
    const calls = { count: 0 };
    Object.assign(window, { shared, calls });
    let tapped = false;
    let open = false;
    for (const name of ['pointerup', 'keydown']) window.addEventListener(name, () => { tapped = true; }, true);
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (data?: ShareData) => (data?.files ?? []).length > 0 });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ files = [] }: ShareData) => {
        calls.count += 1;
        if (open) throw new DOMException('An earlier share has not yet completed.', 'InvalidStateError');
        if (!tapped) throw new DOMException('Must be handling a user gesture.', 'NotAllowedError');
        tapped = false;
        if (ends === 'refused' || files.some(({ name }) => !/\.(txt|csv|pdf|png|jpe?g)$/.test(name))) throw new DOMException('Permission denied', 'NotAllowedError');
        for (const file of files) shared.push({ name: file.name, type: file.type, text: await file.text() });
        open = true;
        if (ends === 'nothing') await new Promise(() => {});
        await new Promise((resolve) => setTimeout(resolve, 200));
        open = false;
        if (ends === 'cancels') throw new DOMException('Share canceled', 'AbortError');
      },
    });
  }, ends);
}
const shareCalls = (page: Page) => page.evaluate(() => (window as unknown as { calls: { count: number } }).calls.count);
const shared = (page: Page) => page.evaluate(() => (window as unknown as { shared: { name: string; type: string; text: string }[] }).shared);
const ARRIVED = 'Did the copy arrive?';
const lastCopy = (page: Page) => main(page).getByText(/^Last copy/);
const costsRow = (page: Page) => main(page).getByRole('button', { name: /^Your usual costs/ });
const costs = (page: Page) => page.getByRole('dialog', { name: 'Your usual costs' });

/** What this phone remembers of a restore that isn't finished. */
const onRestoring = (page: Page) => page.evaluate(() => new Promise<string>((resolve) => {
  const open = indexedDB.open('fofa-restoring');
  open.onupgradeneeded = () => open.result.createObjectStore('begun');
  open.onsuccess = () => {
    const rows = open.result.transaction('begun').objectStore('begun').getAll();
    rows.onsuccess = () => { open.result.close(); resolve(JSON.stringify(rows.result)); };
  };
}));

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
  await choose(page, await sampleCopy());
  await expect(dialog(page)).toContainText('1 cake and 8 ingredients');
  await checkPage(page);
  await button(page, 'Close').click();
  await seed(client, 'sample');
  await settle(page);
  await page.reload();
  await expect(main(page)).toContainText(ONLY_EMPTY);
  await checkPage(page);
  await costsRow(page).click();
  await expect(costs(page).getByLabel('Box')).toHaveValue('1,50');
  await checkPage(page);
  await settle(page);
  await button(page, 'Close').click();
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
    await expect(costsRow(page)).toContainText(/Box 1,50\s€, energy 0,80\s€, delivery 0,00\s€, markup 60\s%/);
    await costsRow(page).tap();
    await costs(page).getByLabel('Box').fill('2,75');
    await costs(page).getByLabel('Markup').fill('80');
    await settle(page);
    await button(page, 'Save').tap();
    await expect(page.getByText('Usual costs saved')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => settingsOf(client)).toMatchObject({ hourlyRate: 12, box: 2.75, energy: 0.8, markup: 80 });
    await expect(costsRow(page)).toContainText(/Box 2,75\s€/);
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
    await costsRow(page).tap();
    await costs(page).getByLabel('Box').fill('2');
    await elsewhere(client, { hourly_rate: 15 });
    await settle(page);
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
    await button(page, 'Save').tap();
    await expect(rate(page)).toBeFocused();
    await expect(main(page)).toContainText('Enter a rate like 12,00.');
    await expect(dialog(page)).toHaveCount(0);
    await costsRow(page).tap();
    await costs(page).getByLabel('Markup').fill('');
    await settle(page);
    await costs(page).getByRole('button', { name: 'Save' }).tap();
    await expect(costs(page)).toContainText('Enter 0 or more.');
    await expect(costs(page).getByLabel('Markup')).toBeFocused();
    expect(await settingsOf(client)).toMatchObject({ hourlyRate: 12, markup: 60 });
  });

  test('leaving without saving is said, and Undo brings back what she typed', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await button(page, 'Settings').tap();
    await rate(page).fill('14');
    await page.goBack();
    await expect(page.getByText('Your new hourly rate wasn’t saved')).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(rate(page)).toHaveValue('14,00');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(14);
    // Saved, so leaving says nothing.
    await settle(page);
    await button(page, 'Done').tap();
    await button(page, 'Back').tap();
    await expect(h1(page, 'Cakes')).toBeVisible();
    await expect(page.getByText('wasn’t saved')).toHaveCount(0);
  });

  test('closing the panel of her usual costs is not saving them, and Undo opens it as it was, from anywhere', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await costsRow(page).tap();
    await costs(page).getByLabel('Delivery').fill('4');
    await page.goBack();
    await expect(page.getByText('Your new costs weren’t saved')).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(costs(page).getByLabel('Delivery')).toHaveValue('4,00');
    await page.goBack();
    await button(page, 'Back').tap();
    await expect(h1(page, 'Cakes')).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(costs(page).getByLabel('Delivery')).toHaveValue('4,00');
    await settle(page);
    await button(page, 'Save').tap();
    await expect.poll(async () => (await settingsOf(client)).delivery).toBe(4);
  });

  test('a rate she is typing is still there after a reload, until she saves it or leaves', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await button(page, 'Settings').tap();
    await expect(main(page)).toContainText('It changes the cost of every cake.');
    await rate(page).fill('14');
    await expect(main(page).getByText('Not saved yet')).toHaveCount(0);
    await page.reload();
    await expect(rate(page)).toHaveValue('14,00');
    // Under the field, in the quiet colour, until it is saved or as it was.
    const line = main(page).getByText('Not saved yet', { exact: true });
    await expect(line).toBeVisible();
    await expect(rate(page)).toHaveAccessibleDescription(/Not saved yet$/);
    await expect(line).toHaveCSS('color', 'rgb(112, 74, 89)');
    await rate(page).fill('12');
    await expect(line).toHaveCount(0);
    await rate(page).fill('14');
    await button(page, 'Save').tap();
    await expect(line).toHaveCount(0);
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(14);
    await settle(page);
    await button(page, 'Done').tap();
    await stepGone(page);
    await page.reload();
    await expect(rate(page)).toHaveValue('14,00');
    await expect(button(page, 'Save')).toHaveCount(0);

    // Leaving gives it up, and says so. Afterwards it doesn't come back by itself.
    await rate(page).fill('15');
    await button(page, 'Back').tap();
    await expect(page.getByText('Your new hourly rate wasn’t saved')).toBeVisible();
    await page.goto('/settings');
    await page.waitForTimeout(500);
    await expect(rate(page)).toHaveValue('14,00');
  });

  test('costs she is typing are still there when the browser was killed, and go when she closes the panel', async ({ her: { page, client } }, info) => {
    needsChromium(page);
    await seed(client, 'sample');
    await page.goto('/settings');
    const start = await killable(page, info.outputPath('browser'));
    const first = await start();
    try {
      await first.page.goto(`${info.project.use.baseURL}/settings`);
      await costsRow(first.page).click();
      await costs(first.page).getByLabel('Delivery').fill('4');
      await costs(first.page).getByLabel('Box').fill('');
      await expect.poll(() => inDatabase(first.page, 'fofa-settings-forms', 'forms')).toMatch(/"delivery":4.*"box":null|"box":null.*"delivery":4/);
    } finally {
      await first.kill();
    }
    const second = await start();
    try {
      const own = second.page;
      await own.goto(`${info.project.use.baseURL}/settings`);
      await expect(costs(own).getByLabel('Delivery')).toHaveValue('4,00');
      await expect(costs(own).getByLabel('Box')).toHaveValue('');
      await costs(own).getByRole('button', { name: 'Close' }).click();
      await expect(own.getByText('Your new costs weren’t saved')).toBeVisible();
      await settle(own);
      await own.reload();
      await own.waitForTimeout(500);
      await expect(own.getByRole('dialog')).toHaveCount(0);
    } finally {
      await second.kill();
    }
  });

  test('what is stored by now doesn’t come back, nor is it asked about', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await rate(page).fill('14');
    await costsRow(page).tap();
    await costs(page).getByLabel('Delivery').fill('4');
    await expect.poll(() => inDatabase(page, 'fofa-settings-forms', 'forms')).toMatch(/"hourlyRate":14.*"delivery":4|"delivery":4.*"hourlyRate":14/);
    // Another device sets the same, while Fofa is closed here.
    await page.goto('about:blank');
    const { error } = await client.from('settings').update({ hourly_rate: 14, delivery: 4 }).gte('hourly_rate', 0);
    expect(error).toBeNull();
    await page.goto('/');
    await expect(main(page)).toContainText(CAKE);
    await page.waitForTimeout(800); // what she has stored now is on this phone
    await button(page, 'Settings').tap();
    await expect(rate(page)).toHaveValue('14,00');
    await page.waitForTimeout(500);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // And later, when it has changed once more, the old value stays away.
    await client.from('settings').update({ hourly_rate: 16, delivery: 6 }).gte('hourly_rate', 0);
    await page.reload();
    await expect(rate(page)).toHaveValue('16,00');
    await page.waitForTimeout(500);
    await expect(rate(page)).toHaveValue('16,00');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await button(page, 'Sign out').tap();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  });

  test('signing out names a rate she is typing, and leaves nothing of it', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await rate(page).fill('14');
    await button(page, 'Sign out').tap();
    await expect(page.getByRole('dialog', { name: 'Unsaved changes' })).toContainText('You have unsaved changes to your hourly rate.');
    await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).tap();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    expect(await inDatabase(page, 'fofa-settings-forms', 'forms')).not.toContain('14');
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('"hourlyRate":14');
  });

  test('a tap on the € opens the field too', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await main(page).getByText('€', { exact: true }).tap();
    await expect(rate(page)).toBeFocused();
    await costsRow(page).tap();
    await settle(page);
    await costs(page).getByText('%', { exact: true }).tap();
    await expect(costs(page).getByLabel('Markup')).toBeFocused();
  });

  test('without a connection they can be read, and a copy still be saved', async ({ her: { page, client }, context }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await expect(rate(page)).toBeEditable();
    await context.setOffline(true);
    await expect(rate(page)).not.toBeEditable();
    await expect(rate(page)).toHaveValue('12,00');
    await expect(main(page)).toContainText(MAY_MISS);
    const download = page.waitForEvent('download');
    await saveCopy(page).tap();
    const copy = await readCopy(await readFile(await (await download).path(), 'utf8'));
    expect(copy.data.cakes.map(({ name }) => name)).toEqual([CAKE]);
    expect(copy.mayMiss).toBe(true);
    // Said once, now in the question.
    await expect(page.getByText(MAY_MISS)).toHaveCount(1);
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
    expect(download.suggestedFilename()).toBe(`fofa-${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}.txt`);
    await expect(lastCopy(page)).toHaveCount(0);
    await expect(main(page)).toContainText(`Is ${download.suggestedFilename()} in your downloads?`);
    await button(page, 'Yes, it’s there').tap();
    await expect(saveCopy(page)).toContainText(`Last copy: ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(today)}`);
    const text = await readFile(await download.path(), 'utf8');

    const { exportedAt: copiedAt } = JSON.parse(text) as { exportedAt: string };

    const other = await another(page);
    await other.page.goto('/settings');
    await choose(other.page, text);
    await expect(dialog(other.page)).toContainText('2 cakes and 8 ingredients');
    await settle(other.page);
    await button(other.page, 'Restore').tap();
    await expect(dialog(other.page)).toContainText(`Your 2 cakes from the copy of ${moment(new Date(copiedAt))}, are back, and every price is the same.`);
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
    for (const text of ['hello', '{"a":1}', '[1, 2, 3]', '{"ingredients":[],"recipes":[]}']) {
      await choose(page, text, 'notes.json');
      await expect(main(page).getByRole('alert')).toHaveText('This file isn’t a copy from Fofa. Choose the Fofa copy you saved.');
    }
    await expect(dialog(page)).toHaveCount(0);
    expect((await loadWorkspace(client)).ingredients).toEqual([]);
    await choose(page, await sampleCopy());
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    await expect(dialog(page)).toContainText(`Saved on ${SAMPLE_TIME}, with your usual costs.`);
  });

  test('a lost answer is not a failure: Fofa looks again, and then knows', async ({ her: { page, client } }) => {
    await page.goto('/settings');
    let sent = 0;
    await page.route(IMPORT, async (route) => { sent += 1; await route.fetch(); await route.abort(); });
    await choose(page, await sampleCopy());
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(dialog(page)).toContainText(BACK, { timeout: 15_000 });
    expect(sent).toBe(1);
    const { cakes, ingredients } = await loadWorkspace(client);
    expect([cakes.length, ingredients.length]).toEqual([1, 8]);
  });

  test('the app closes in the middle: at the next start it is finished, and only then called done', async ({ her: { page, client } }) => {
    const copy = await sampleCopy((all) => ({
      ...all, ingredients: all.ingredients.map((item) => (item.name.startsWith('Flour') ? { ...item, deletedAt: '2026-12-01T00:00:00.000Z' } : item)),
    }));
    await page.goto('/settings');
    // It arrives, and nothing after that does.
    await page.route(IMPORT, async (route) => {
      await route.fetch();
      await page.route('**/rest/v1/**', () => {});
    });
    await choose(page, copy);
    await settle(page);
    await button(page, 'Restore').tap();
    await expect.poll(async () => (await loadWorkspace(client)).cakes.length).toBe(1);
    await page.unrouteAll();
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: 'Everything is back' })).toContainText(BACK);
    const flour = (await loadWorkspace(client)).ingredients.find((item) => item.name.startsWith('Flour'));
    expect(flour?.deletedAt).not.toBeNull();
    await settle(page);
    await button(page, 'See your cakes').tap();
    await stepGone(page);
    await page.reload();
    await expect(main(page)).toContainText(CAKE);
    await page.waitForTimeout(1000);
    await expect(dialog(page)).toHaveCount(0);
  });

  test('the app closes before anything arrived: she is told that, and can go on', async ({ her: { page, client } }) => {
    await page.goto('/settings');
    await page.route(IMPORT, () => {});
    await choose(page, await sampleCopy());
    await settle(page);
    await button(page, 'Restore').tap();
    await expect.poll(async () => (await onRestoring(page))).toContain(CAKE);
    await page.goto('/');
    await page.unrouteAll();
    await expect(dialog(page)).toContainText('You began to restore this copy, and nothing of it has arrived.');
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(dialog(page)).toContainText(BACK);
    expect((await loadWorkspace(client)).cakes).toHaveLength(1);
  });

  test('she closes the panel while Fofa doesn’t know: it goes on, and tells her', async ({ her: { page } }) => {
    await page.goto('/settings');
    await page.route(IMPORT, async (route) => {
      await route.fetch();
      await page.route('**/rest/v1/**', (other) => other.abort());
      await route.abort();
    });
    await choose(page, await sampleCopy());
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(dialog(page).getByRole('alert')).toContainText('No answer yet, so Fofa doesn’t know whether everything arrived.', { timeout: 40_000 });
    await expect(button(page, 'Check again')).toBeVisible();
    await button(page, 'Close').tap();
    await page.unrouteAll();
    await expect(page.getByRole('dialog', { name: 'Everything is back' })).toBeVisible({ timeout: 25_000 });
  });

  test('finished in the background while another file is open: each is called by its name', async ({ her: { page } }) => {
    await page.goto('/settings');
    let slow = Promise.resolve();
    let finish = () => {};
    await page.route(IMPORT, async (route) => {
      await route.fetch();
      await page.route('**/rest/v1/**', (other) => other.abort());
      await route.abort();
    });
    await choose(page, await sampleCopy());
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(button(page, 'Check again')).toBeVisible({ timeout: 40_000 });
    await page.unrouteAll();
    // From now on Fofa hears that it arrived, but only after she has chosen another file.
    slow = new Promise((done) => { finish = done; });
    await page.route('**/rest/v1/cakes*', async (route) => { await slow; await route.continue(); });
    await button(page, 'Close').tap();
    await settle(page);
    const other = await sampleCopy((all) => ({ ...all, cakes: all.cakes.map((cake) => ({ ...cake, name: 'Other file' })) }));
    await choose(page, other);
    await expect(dialog(page)).toContainText('Other file');
    finish();
    await page.waitForTimeout(1500);
    // The open panel is still about the other file, and says nothing of the first.
    await expect(dialog(page)).toHaveCount(1);
    await expect(dialog(page)).toContainText('Other file');
    await button(page, 'Restore').tap();
    await expect(dialog(page).getByRole('alert')).toContainText('nothing was restored.', { timeout: 20_000 });
    await settle(page);
    await button(page, 'Got it').tap();
    await expect(page.getByRole('dialog', { name: 'Everything is back' })).toContainText(BACK);
  });

  test('looking goes on when she opens and closes another file meanwhile, and that look fails', async ({ her: { page } }) => {
    // Fofa tries for a while before it says that it doesn't know, and looks again after ten seconds.
    test.slow();
    await page.goto('/settings');
    await page.route(IMPORT, async (route) => {
      await route.fetch();
      await page.route('**/rest/v1/**', (other) => other.abort());
      await route.abort();
    });
    await choose(page, await sampleCopy());
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(button(page, 'Check again')).toBeVisible({ timeout: 40_000 });
    await page.unrouteAll();
    // Fofa looks in the background, and gets no for an answer, but not yet.
    let answer = () => {};
    const held = new Promise<void>((done) => { answer = done; });
    let asked = 0;
    await page.route('**/rest/v1/cakes*', async (route) => {
      asked += 1;
      await held;
      await route.fulfill({ status: 403, json: { code: '42501', message: 'no' } });
    });
    await button(page, 'Close').tap();
    await expect.poll(() => asked).toBeGreaterThan(0);
    await settle(page);
    await choose(page, await sampleCopy((all) => ({ ...all, cakes: all.cakes.map((cake) => ({ ...cake, name: 'Other file' })) })));
    await expect(dialog(page)).toContainText('Other file');
    await settle(page);
    await button(page, 'Close').tap();
    await expect(dialog(page)).toHaveCount(0);
    await settle(page);
    answer();
    await page.waitForTimeout(500);
    await page.unrouteAll();
    // Without a restart.
    await expect(page.getByRole('dialog', { name: 'Everything is back' })).toBeVisible({ timeout: 20_000 });
  });

  test('two tabs with two files: the second one is refused, and nothing is mixed', async ({ her: { page, client }, context }) => {
    await page.goto('/settings');
    await kept(page, 'hourlyRate');
    const second = await context.newPage();
    await second.goto('/settings');
    let finish = () => {};
    const held = new Promise<void>((done) => { finish = done; });
    await page.route(IMPORT, async (route) => { await held; await route.continue(); });
    await choose(page, await sampleCopy());
    await choose(second, await sampleCopy((all) => ({ ...all, cakes: all.cakes.map((cake) => ({ ...cake, id: 'two', legacyId: 'two', name: 'Other file' })) })));
    await settle(page);
    await button(page, 'Restore').tap();
    await page.waitForTimeout(500);
    await button(second, 'Restore').tap();
    await second.waitForTimeout(1000);
    finish();
    await expect(dialog(page)).toContainText(BACK);
    await expect(dialog(second).getByRole('alert')).toContainText('nothing was restored.');
    expect((await loadWorkspace(client)).cakes.map(({ name }) => name)).toEqual([CAKE]);
  });

  test('while nothing has arrived her own costs are there, and stay if she stops', async ({ her: { page, client } }) => {
    await client.from('settings').insert({ hourly_rate: 99, box: 1, energy: 1, delivery: 0, markup: 50, menu_title: 'Menu' });
    await page.goto('/settings');
    await expect(rate(page)).toHaveValue('99,00');
    await page.route(IMPORT, () => {});
    await choose(page, await sampleCopy());
    await settle(page);
    await button(page, 'Restore').tap();
    await expect.poll(async () => (await settingsOf(client)).hourlyRate).toBe(12);
    await page.goto('/settings');
    await page.unrouteAll();
    await expect(dialog(page)).toContainText('nothing of it has arrived');
    expect((await settingsOf(client)).hourlyRate).toBe(99);
    await button(page, 'Close').tap();
    await expect.poll(() => onRestoring(page)).toBe('[]');
    await expect(rate(page)).toHaveValue('99,00');
    await stepGone(page);
    await page.reload();
    await expect(rate(page)).toHaveValue('99,00');
    await page.waitForTimeout(1000);
    await expect(dialog(page)).toHaveCount(0);
  });

  test('a damaged copy and one from a newer Fofa are refused, each with its reason', async ({ her: { page, client } }) => {
    await page.goto('/settings');
    const copy = await sampleCopy();
    const alert = main(page).getByRole('alert');
    for (const text of [copy.replace('Basque', 'Basqe'), copy.slice(0, copy.length / 2)]) {
      await choose(page, text);
      await expect(alert).toHaveText('This copy is damaged, so nothing was restored.');
    }
    await choose(page, copy.replace('"version": 2', '"version": 3'));
    await expect(alert).toHaveText('This copy is from a newer Fofa. Update Fofa first.');
    await expect(dialog(page)).toHaveCount(0);
    expect((await loadWorkspace(client)).ingredients).toEqual([]);
  });

  test('a file of the old app: what was repaired is said, and never “every price is the same”', async ({ her: { page } }) => {
    await page.goto('/settings');
    await choose(page, JSON.stringify({ ...SAMPLE, recipes: [{ ...SAMPLE.recipes[0], type: 'pie' }, { ...SAMPLE.recipes[0], id: 'two', name: 'Two' }] }));
    await expect(dialog(page)).toContainText('Basque cheesecake: The type couldn’t be read. It’s a cake now.');
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(dialog(page)).toContainText('Your 2 cakes from the old app’s file are back.');
    await expect(dialog(page)).toContainText('Basque cheesecake: The type couldn’t be read. It’s a cake now.');
    await expect(dialog(page)).not.toContainText('every price is the same');
    await expect(page.getByRole('dialog', { name: 'Everything is back' })).toHaveCount(0);
  });

  test('she added a cake on another device meanwhile: nothing is mixed', async ({ her: { page, client } }) => {
    await page.goto('/settings');
    await choose(page, await sampleCopy());
    await client.from('ingredients').insert({ name: 'Flour', price: 1, amount: 1, unit: 'kg' });
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(dialog(page).getByRole('alert')).toContainText('Your account already has cakes or ingredients, so nothing was restored.');
    expect((await loadWorkspace(client)).cakes).toEqual([]);
  });

  test('whatever isn’t as in the copy is listed, never hidden', async ({ her: { page } }) => {
    await page.goto('/settings');
    await choose(page, await sampleCopy());
    // As if the database had changed something on the way.
    await page.route('**/rest/v1/cakes?select=*%2C*', async (route) => {
      const answer = await route.fetch();
      const rows = await answer.json() as { my_price: number | null }[];
      await route.fulfill({ response: answer, json: rows.map((row) => ({ ...row, my_price: 1 })) });
    });
    await settle(page);
    await button(page, 'Restore').tap();
    const sheet = page.getByRole('dialog', { name: 'Please check these' });
    await expect(sheet).toContainText(`Your cakes from the copy of ${SAMPLE_TIME}, are back, but these differ from it:`);
    await expect(sheet).toContainText('Basque cheesecake is different: price.');
    await expect(sheet).toContainText('Basque cheesecake doesn’t cost the same as before.');
    await expect(sheet).not.toContainText('every price is the same');
  });

  test('she closes the panel while it restores: a message tells her when it’s done', async ({ her: { page } }) => {
    await page.goto('/settings');
    await choose(page, await sampleCopy());
    let finish = () => {};
    const held = new Promise<void>((done) => { finish = done; });
    await page.route(IMPORT, async (route) => { await held; await route.continue(); });
    await settle(page);
    await button(page, 'Restore').tap();
    await expect(button(page, 'Restoring…')).toBeDisabled();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    finish();
    await expect(page.getByText(BACK)).toBeVisible();
    await expect(main(page)).toContainText(ONLY_EMPTY);
  });

  test('says what is in the copy, and what isn’t', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await expect(main(page)).toContainText(CONTENT);
  });

  test('what is in the copy takes two lines', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/settings');
      const lines = await main(page).getByText(CONTENT).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
      });
      expect(lines).toBeLessThanOrEqual(2);
    }
  });

  test('on Android she shares it as text, and it counts once she says that it arrived', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await android(page);
    await page.goto('/settings');
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    await saveCopy(page).tap();
    await expect(main(page)).toContainText(ARRIVED);
    const [file] = await shared(page);
    expect(file).toMatchObject({ name: expect.stringMatching(/^fofa-\d{4}-\d\d-\d\d\.txt$/), type: 'text/plain' });
    expect((await readCopy(file!.text)).data.cakes.map(({ name }) => name)).toEqual([CAKE]);
    expect(await shareCalls(page)).toBe(1);
    expect(downloads).toBe(0);
    // She picked an app. That is all the phone knows.
    await expect(lastCopy(page)).toHaveCount(0);
    await button(page, 'Yes, it’s there').tap();
    await expect(lastCopy(page)).toContainText(day(new Date()));
    await expect(main(page)).not.toContainText(ARRIVED);

    // By mistake: Undo asks again.
    await button(page, 'Undo').tap();
    await expect(lastCopy(page)).toHaveCount(0);
    await expect(main(page)).toContainText(ARRIVED);
  });

  test('the question waits over a restart, for a day, and “Not yet” leaves it open', async ({ her: { page, client, account } }) => {
    await seed(client, 'sample');
    await android(page);
    await page.goto('/settings');
    await saveCopy(page).tap();
    await expect(main(page)).toContainText(ARRIVED);
    await page.reload();
    await expect(main(page)).toContainText(ARRIVED);
    await button(page, 'Not yet').tap();
    await expect(main(page)).toContainText('The question stays here until tomorrow.');
    await expect(main(page)).toContainText(ARRIVED);
    await expect(lastCopy(page)).toHaveCount(0);
    await page.reload();
    await expect(main(page)).toContainText(ARRIVED);
    // The copy counts from when it was made, not from when she answers.
    const age = (hours: number) => page.evaluate(([key, hours]) => {
      const note = JSON.parse(localStorage.getItem(key as string)!);
      note.asking.madeAt = new Date(Date.now() - (hours as number) * 3_600_000).toISOString();
      localStorage.setItem(key as string, JSON.stringify(note));
    }, [`fofa-copy/${account.id}`, hours] as const);
    await age(23);
    await page.reload();
    await button(page, 'Yes, it’s there').tap();
    await expect(lastCopy(page)).toBeVisible();
    const last = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).last as string, `fofa-copy/${account.id}`);
    expect(Math.abs(Date.now() - 23 * 3_600_000 - Date.parse(last))).toBeLessThan(60_000);
    await button(page, 'Undo').tap();
    await expect(main(page)).toContainText(ARRIVED);
    await age(25);
    await page.reload();
    await expect(saveCopy(page)).toBeVisible();
    await expect(main(page)).not.toContainText(ARRIVED);
  });

  test('a share she cancels says nothing, and doesn’t count', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await android(page, 'cancels');
    await page.goto('/settings');
    await saveCopy(page).tap();
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    await page.waitForTimeout(3500);
    await expect(lastCopy(page)).toHaveCount(0);
    await expect(page.getByText(/downloads|arrive|Couldn’t|no copy/)).toHaveCount(0);
    await page.reload();
    await expect(saveCopy(page)).toBeEnabled();
    await expect(main(page)).not.toContainText(ARRIVED);
  });

  test('a share the phone refuses becomes a download, without a second try', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await android(page, 'refused');
    await page.goto('/settings');
    const download = page.waitForEvent('download');
    await saveCopy(page).tap();
    expect((await download).suggestedFilename()).toMatch(/^fofa-.*\.txt$/);
    expect(await shareCalls(page)).toBe(1);
    await expect(main(page)).toContainText('in your downloads?');
    await expect(lastCopy(page)).toHaveCount(0);
  });

  test('a share that never answers asks after a moment, and doesn’t block the next copy', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await android(page, 'nothing');
    await page.goto('/settings');
    await saveCopy(page).tap();
    await expect(main(page)).toContainText(ARRIVED, { timeout: 8000 });
    const download = page.waitForEvent('download');
    await saveCopy(page).tap();
    await download;
    await expect(main(page)).toContainText('in your downloads?');
  });

  test('a copy holds what is in the account now, not what this phone last heard', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await expect(saveCopy(page)).toBeEnabled();
    await client.from('cakes').update({ my_price: 71 }).eq('name', CAKE);
    const download = page.waitForEvent('download');
    await saveCopy(page).tap();
    const copy = await readCopy(await readFile(await (await download).path(), 'utf8'));
    expect(copy.data.cakes[0]!.myPrice).toBe(71);
    expect(copy.mayMiss).toBe(false);
    await expect(page.getByText(MAY_MISS)).toHaveCount(0);
  });

  test('when the newest can’t be had, the copy says that something may be missing, also without a notice', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await expect(saveCopy(page)).toBeEnabled();
    // Nothing answers, and the phone says that it is online.
    await page.route('**/rest/v1/**', () => {});
    const download = page.waitForEvent('download');
    const started = Date.now();
    await saveCopy(page).tap();
    const copy = await readCopy(await readFile(await (await download).path(), 'utf8'));
    expect(Date.now() - started).toBeLessThan(6500);
    expect(copy.mayMiss).toBe(true);
    await expect(main(page)).toContainText(MAY_MISS);
  });

  test('a download that never arrived isn’t a copy', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    await saveCopy(page).tap();
    await button(page, 'No').tap();
    await expect(main(page)).toContainText('Then there is no copy yet. Try again.');
    await expect(lastCopy(page)).toHaveCount(0);
    await page.reload();
    await expect(saveCopy(page)).toBeVisible();
    await expect(lastCopy(page)).toHaveCount(0);
    await saveCopy(page).tap();
    await button(page, 'Yes, it’s there').tap();
    await page.reload();
    await expect(lastCopy(page)).toBeVisible();
  });

  test('a copy that isn’t right is never saved', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    // The account holds something that no copy can bring back.
    await page.route('**/rest/v1/ingredients*', async (route) => {
      const answer = await route.fetch();
      const rows = await answer.json() as { unit: string }[];
      await route.fulfill({ response: answer, json: rows.map((row, index) => (index === 0 ? { ...row, unit: 'cup' } : row)) });
    });
    await android(page);
    await page.goto('/settings');
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    await saveCopy(page).tap();
    await expect(main(page).getByRole('alert')).toHaveText('Fofa couldn’t check this copy, so it wasn’t saved. Try again, and tell us if it happens twice.');
    expect(await shared(page)).toEqual([]);
    expect(downloads).toBe(0);
    await expect(lastCopy(page)).toHaveCount(0);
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
    expect((await download).suggestedFilename()).toMatch(/^fofa-\d{4}-\d\d-\d\d\.txt$/);
    // Not before she has seen it. The question is not hidden behind the navigation.
    await expect(button(page, 'Yes, it’s there')).toBeInViewport({ ratio: 1 });
    const end = (await button(page, 'Yes, it’s there').boundingBox())!;
    expect(end.y + end.height).toBeLessThanOrEqual((await page.getByRole('navigation').boundingBox())!.y);
    await expect(reminder).toBeVisible();
    await button(page, 'Yes, it’s there').tap();
    await expect(reminder).toHaveCount(0);
  });

  test('what Settings saves is what the check in the code reads', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/settings');
    const waiting = page.waitForEvent('download');
    await saveCopy(page).tap();
    const text = await readFile(await (await waiting).path(), 'utf8');
    const { exportedAt } = JSON.parse(text) as { exportedAt: string };
    expect(text).toBe((await copyOf(await loadWorkspace(client), exportedAt)).text);
  });
});

test('settings in order, and the copy in sight without scrolling', async ({ her: { page, client } }, info) => {
  test.skip(info.project.name === 'computer', 'two columns there');
  await seed(client, 'sample');
  await page.goto('/settings');
  await expect(saveCopy(page)).toBeVisible();
  if (info.project.name === 'phone') await expect(saveCopy(page)).toBeInViewport({ ratio: 1 });
  const tops = await Promise.all([rate(page), saveCopy(page), main(page).getByRole('link', { name: 'Recently deleted' }), main(page).getByText(ONLY_EMPTY),
    costsRow(page), button(page, 'Sign out')].map(async (part) => (await part.boundingBox())!.y));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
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
  await choose(page, await sampleCopy());
  await settle(page);
  await cutOff(page);
  await button(page, 'Restore').tap();
  await expect(dialog(page).getByRole('alert')).toContainText('Couldn’t reach Fofa, so nothing was restored yet.', { timeout: 40_000 });
  await reconnect(page);
  await button(page, 'Try again').tap();
  await expect(dialog(page)).toContainText(BACK);
  expect((await loadWorkspace(client)).cakes).toHaveLength(1);
});
