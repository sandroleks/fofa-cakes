// The menu, the posters made from it, and the ticket of a cake.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import { inDatabase, killable } from './browser';
import { kept } from './device';
import { arrived, expect, seed, needsChromium, test, stepGone } from './session';

const CAKE = 'Basque cheesecake';
const SAVE = '**/rest/v1/rpc/save_cake';
const TODAY = '2026-12-22';

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const cards = (page: Page) => main(page).getByRole('listitem');
const card = (page: Page, name = CAKE) => cards(page).filter({ hasText: name }).getByRole('button');
const toggle = (page: Page, name = CAKE) => page.getByRole('switch', { name: `${name} on the menu`, exact: true });
const make = (page: Page) => page.getByRole('button', { name: /^Make (\d+ )?posters?$/ });
const details = (page: Page, name = CAKE) => page.getByRole('dialog', { name });
const posters = (page: Page) => page.getByRole('dialog', { name: /^Posters?$/ });
const ticket = (page: Page) => page.getByRole('dialog', { name: 'Ticket' });
const pictures = (page: Page) => page.getByRole('dialog').getByRole('img');
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

const stored = async (client: SupabaseClient, name = CAKE) =>
  (await loadWorkspace(client)).cakes.find((cake) => cake.name === name)!;

interface Row { name: string; type?: string; on_menu?: boolean; weight_label?: string; description?: string; my_price?: number; labour_hours?: number; box?: number; energy?: number }
async function add(client: SupabaseClient, cakes: Row[]) {
  const { error } = await client.from('cakes').insert(cakes.map((cake, index) => ({
    type: 'cake', box: 1.5, energy: 0.8, delivery: 0, labour_hours: 2, markup: 60, on_menu: false,
    weight_label: '', description: '', my_price: null, position: index + 10, ...cake,
  })));
  if (error) throw error;
}
async function set(client: SupabaseClient, fields: Record<string, unknown>, name = CAKE) {
  const { error } = await client.from('cakes').update(fields).eq('name', name);
  if (error) throw error;
}
const SIX: Row[] = [
  { name: 'Lemon cake', on_menu: true, my_price: 48, weight_label: '1,4 kg', description: 'Fresh and light.' },
  { name: 'Napoleon', on_menu: true, my_price: 38 },
  { name: 'Honey cake', on_menu: true, my_price: 40 },
  { name: 'Tiramisu', type: 'dessert', on_menu: true, my_price: 30 },
  { name: 'Pavlova', type: 'dessert', on_menu: true, my_price: 24 },
];

async function open(page: Page) {
  await page.goto('/menu');
  await expect(page.getByRole('heading', { level: 1, name: 'Menu' })).toBeVisible();
  // The head stands before her cakes do, over grey cards or none.
  await expect(main(page).locator('li, h2').first()).toBeVisible();
}

/** Notes every text that is drawn on a canvas, and the day is always the same. */
async function watchDrawing(page: Page) {
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00`));
  await page.addInitScript(() => {
    const drawn: string[] = [];
    (window as unknown as { drawn: string[] }).drawn = drawn;
    const before = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function fillText(text, ...rest) {
      drawn.push(text);
      return before.call(this, text, ...rest);
    };
  });
}
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { drawn: string[] }).drawn.join('\n').replaceAll('\u00a0', ' '));

/** A phone that can share files, or can't. What is shared is noted. `fails`: with this error. */
async function sharing(page: Page, can: boolean, fails?: string) {
  await page.addInitScript(({ can, fails }) => {
    const shared: { names: string[]; sizes: number[]; bytes: string[]; keys: string[] }[] = [];
    Object.assign(window, { shared });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: can ? (data: ShareData) => (data.files?.length ?? 0) > 0 : () => false });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        const files = data.files ?? [];
        const digest = async (file: File) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))).join();
        shared.push({ names: files.map((file) => file.name), sizes: files.map((file) => file.size), bytes: await Promise.all(files.map(digest)), keys: Object.keys(data) });
        if (fails) throw new DOMException('no', fails);
      },
    });
  }, { can, fails });
}
const shared = (page: Page) => page.evaluate(() => (window as unknown as { shared: { names: string[]; bytes: string[]; keys: string[] }[] }).shared);
/** The bytes of the pictures she sees. */
const seen = (page: Page) => pictures(page).evaluateAll((images) => Promise.all((images as HTMLImageElement[]).map(async (image) => {
  // Null for one that is just being replaced.
  const data = await fetch(image.src).then((response) => response.arrayBuffer(), () => null);
  if (!data) return null;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join();
})));

/** Drawings stay unfinished until the returned function is called. */
async function holdPictures(page: Page) {
  await page.evaluate(() => {
    const before = HTMLCanvasElement.prototype.toBlob;
    const waiting: (() => void)[] = [];
    HTMLCanvasElement.prototype.toBlob = function toBlob(...args) { waiting.push(() => before.apply(this, args)); };
    Object.assign(window, { release: () => { HTMLCanvasElement.prototype.toBlob = before; waiting.forEach((go) => go()); } });
  });
  return () => page.evaluate(() => (window as unknown as { release: () => void }).release());
}

/** She looks at the app again, and it reads everything anew. */
async function refresh(page: Page) {
  const read = page.waitForResponse('**/rest/v1/cakes*');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await read;
}

async function checkPage(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  await arrived(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

/** One filled button on a screen, and so one thing to do. */
async function oneMainButton(page: Page, where: string) {
  const filled = await page.locator(where).evaluateAll((places) => {
    const accent = 'rgb(181, 23, 75)';
    return places.flatMap((place) => [...place.querySelectorAll('button, a, button *')])
      .filter((element) => getComputedStyle(element).backgroundColor === accent && element.getBoundingClientRect().width > 0
        && getComputedStyle(element).visibility === 'visible').length;
  });
  expect(filled).toBe(1);
}

test.describe('on every size', () => {
  test('each cake is a card with its drawing, price, weight and a switch', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await add(client, [{ name: 'Lemon cake', my_price: 48, weight_label: '1,4 kg', description: 'Fresh and light.', on_menu: true }, { name: 'Napoleon' }]);
    await set(client, { on_menu: true, weight_label: '', description: '' });
    await open(page);
    await expect(cards(page)).toHaveCount(3);
    // Only what this screen is for. The description is a tap away.
    await expect(card(page, 'Lemon cake')).toHaveText(/^Lemon cake\s*48,00\s€\s*1,4 kg$/);
    await expect(card(page)).toHaveText(/^Basque cheesecake\s*64,89\s€\s*$/);
    await expect(card(page).locator('svg').first()).toBeVisible();
    await expect(toggle(page, 'Lemon cake')).toBeChecked();
    await expect(toggle(page, 'Napoleon')).not.toBeChecked();
    // Not by colour alone: a tick, and the knob on the other side.
    await expect(toggle(page, 'Lemon cake').locator('svg')).toBeVisible();
    await expect(toggle(page, 'Napoleon').locator('svg')).toHaveCount(0);
    await expect(page.getByText('2 of 3 cakes on the menu')).toBeVisible();
    await expect(make(page)).toHaveText('Make 1 poster');
    await checkPage(page);
    await oneMainButton(page, 'main, header');

    await card(page, 'Lemon cake').click();
    await expect(details(page, 'Lemon cake')).toBeVisible();
    // A calm form: two fields and Save.
    await expect(details(page, 'Lemon cake').getByRole('textbox')).toHaveCount(2);
    await expect(details(page, 'Lemon cake')).toHaveText(/^Lemon cakeWeightDescriptionFresh and light\.16 of 140Save$/);
    await oneMainButton(page, 'dialog');
    await checkPage(page);
  });

  test('before any cake has a text, one line says where it goes, and an ordinary name stays whole', async ({ her: { page, client } }, info) => {
    await seed(client, 'sample');
    await set(client, { on_menu: true, weight_label: '', description: '' });
    await open(page);
    const hint = page.getByText('Tap a cake to add its weight.');
    await expect(hint).toBeVisible();
    await expect(card(page)).toHaveAccessibleDescription('Weight and description');
    if (info.project.name !== 'small') {
      const lines = await cards(page).locator('[data-name]').evaluate((name) => Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight)));
      expect(lines).toBe(1);
    }
    await checkPage(page);
    await card(page).click();
    await page.getByLabel('Description').fill('Creamy');
    await button(page, 'Save').click();
    await expect(hint).toHaveCount(0);
  });

  test('a cake that is off keeps its colours', async ({ her: { page, client } }) => {
    await add(client, SIX.map((cake, index) => ({ ...cake, on_menu: index === 0 })));
    await open(page);
    const looks = await cards(page).evaluateAll((items) => items.slice(0, 2).map((item) => {
      const picture = item.querySelector('[data-look]')!;
      const { filter, opacity } = getComputedStyle(picture);
      return { filter, paler: Number(opacity) < 1 };
    }));
    expect(looks).toEqual([{ filter: 'none', paler: false }, { filter: 'none', paler: true }]);
  });

  test('forty cakes with long names stay in line, and each switch has room', async ({ her: { page, client } }) => {
    await add(client, Array.from({ length: 40 }, (_, i) => ({
      name: `${i + 1} ${['Chocolate and raspberry layer cake with pistachio cream', 'Bolo de cenoura com cobertura de chocolate', 'Supercalifragilisticexpialidocious-Geburtstagstorte', 'Tiramisu'][i % 4]}`,
      on_menu: i % 2 === 0, my_price: [1234.5, 82, 9, 48][i % 4],
      weight_label: ['about 3,5 kg, enough for 24 slices', '', '1 kg', ''][i % 4],
      description: ['', 'Dark chocolate sponge, milk chocolate mousse, salted caramel, roasted hazelnuts and a glossy ganache.', '', ''][i % 4],
    })));
    await open(page);
    await expect(cards(page)).toHaveCount(40);
    const boxes = await cards(page).evaluateAll((items) => items.map((item) => {
      const [text, control] = [item.querySelector('button')!, item.querySelector('[role=switch]')!].map((one) => one.getBoundingClientRect());
      const name = item.querySelector('[data-name]')!.getBoundingClientRect();
      return {
        left: Math.round(name.left - item.getBoundingClientRect().left), right: Math.round(item.getBoundingClientRect().right - control!.right),
        fits: text!.right <= control!.left && control!.width >= 44 && control!.height >= 44 && control!.right <= window.innerWidth && item.scrollWidth <= item.clientWidth,
      };
    }));
    expect(boxes.filter(({ fits }) => !fits)).toEqual([]);
    for (const edge of ['left', 'right'] as const) expect(new Set(boxes.map((box) => box[edge])).size).toBe(1);
    // Five on each.
    await expect(make(page)).toHaveText('Make 4 posters');
    await checkPage(page);
    // The main action is still there at the end of the list.
    await cards(page).last().scrollIntoViewIfNeeded();
    await expect(make(page)).toBeInViewport();
    await page.getByRole('searchbox', { name: 'Find a cake' }).fill('cenoura');
    await expect(cards(page)).toHaveCount(10);
    // Searching changes what she sees, not what is on the menu.
    await expect(make(page)).toHaveText('Make 4 posters');
  });

  test('without cakes, and with none on the menu, the first step', async ({ her: { page, client } }) => {
    await open(page);
    await expect(page.getByRole('heading', { name: 'No cakes yet' })).toBeVisible();
    await expect(main(page).locator('svg').first()).toBeVisible();
    await expect(make(page)).toHaveCount(0);
    await checkPage(page);
    await page.getByRole('link', { name: 'Add cake' }).click();
    await expect(page).toHaveURL('/cakes/new');

    await add(client, SIX.map((cake) => ({ ...cake, on_menu: false })));
    await page.goto('/menu');
    await expect(page.getByRole('heading', { name: 'Your menu is empty' })).toBeVisible();
    await expect(page.getByText('0 of 5 cakes on the menu')).toBeVisible();
    await checkPage(page);
    // Switching the first one on moves nothing under her finger.
    const place = () => toggle(page, 'Pavlova').evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
    const before = await place();
    await toggle(page, 'Pavlova').click();
    await expect(toggle(page, 'Pavlova')).toBeChecked();
    await expect(page.getByText('1 of 5 cakes on the menu')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your menu is empty' })).toHaveCount(0);
    expect(await place()).toBe(before);
  });

  test('the posters and a ticket fit the screen', async ({ her: { page, client } }) => {
    await sharing(page, true);
    await seed(client, 'sample');
    await add(client, SIX);
    await set(client, { on_menu: true });
    await open(page);
    await make(page).click();
    await expect(pictures(page)).toHaveCount(2);
    for (const name of ['Share 2 pictures', 'Save picture']) await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    const first = (await pictures(page).first().boundingBox())!;
    expect(first.width / first.height).toBeCloseTo(9 / 16, 2);
    await expect(pictures(page).first()).toBeInViewport({ ratio: 0.99 });
    await oneMainButton(page, 'dialog');
    await checkPage(page);
    await page.goto('/');
    await page.getByRole('main').getByRole('link').filter({ hasText: CAKE }).click();
    await button(page, 'Ticket').click();
    await expect(pictures(page)).toBeInViewport({ ratio: 0.99 });
    await expect(button(page, 'Save picture')).toBeInViewport({ ratio: 1 });
    await checkPage(page);
  });
});

test.describe('the menu', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  test('switches are stored, and a tap on one never opens the card', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await add(client, SIX.slice(0, 2));
    await set(client, { on_menu: false });
    const { version } = await stored(client);
    await open(page);
    await toggle(page).tap();
    await expect(toggle(page)).toBeChecked();
    await expect(page.getByText('3 of 3 cakes on the menu')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await stored(client)).onMenu).toBe(true);
    await toggle(page, 'Napoleon').tap();
    await toggle(page, 'Lemon cake').tap();
    await toggle(page, 'Lemon cake').tap();
    await toggle(page, 'Lemon cake').tap();
    await expect.poll(async () => (await loadWorkspace(client)).cakes.filter((cake) => cake.onMenu).map((cake) => cake.name)).toEqual([CAKE]);
    await page.reload();
    await expect(page.getByText('1 of 3 cakes on the menu')).toBeVisible();
    // Nothing else of the cake was touched.
    expect(await stored(client)).toMatchObject({ version: version + 1, myPrice: null });
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('with the keyboard: a switch, and Enter in the weight', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: false, weight_label: '' });
    await open(page);
    await toggle(page).focus();
    await page.keyboard.press('Space');
    await expect(toggle(page)).toBeChecked();
    await expect(toggle(page)).toBeFocused();
    await card(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Weight')).toBeFocused();
    await page.keyboard.type('900 g');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Description')).toBeFocused();
    await page.keyboard.press('Control+Enter');
    await expect(details(page)).toHaveCount(0);
    await expect(card(page)).toBeFocused();
    await expect.poll(async () => (await stored(client)).weightLabel).toBe('900 g');
  });

  test('weight and description are stored, and are on the poster', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await seed(client, 'sample');
    await set(client, { on_menu: true, weight_label: '', description: '' });
    await open(page);
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await page.getByLabel('Description').fill('Burnt top, creamy middle.');
    await expect(details(page).getByText('25 of 140')).toBeVisible();
    // Said only when there is little left.
    await expect(details(page).getByText('of 34')).toHaveCount(0);
    await button(page, 'Save').tap();
    await expect(details(page)).toHaveCount(0);
    await expect(card(page)).toContainText('1,2 kg');
    await expect.poll(async () => { const { weightLabel, description } = await stored(client); return [weightLabel, description]; })
      .toEqual(['1,2 kg', 'Burnt top, creamy middle.']);

    await make(page).tap();
    await expect(pictures(page)).toHaveCount(1);
    const text = await drawn(page);
    for (const part of [CAKE, 'Cheesecakes', '1,2 kg  ·  64,89 €', 'Burnt top, creamy middle.']) expect(text).toContain(part);

    // Undo brings the old text back.
    await page.goBack();
    await button(page, 'Undo').tap();
    await expect(card(page)).not.toContainText('1,2 kg');
    await expect.poll(async () => (await stored(client)).weightLabel).toBe('');
  });

  test('text that is too long for a poster says so, and can’t be saved', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await open(page);
    await card(page).tap();
    await page.getByLabel('Weight').fill('x'.repeat(35));
    await expect(details(page).getByText('35 of 34')).toBeVisible();
    // Two lines of 70 signs. What a long word leaves empty on the first one is used up too.
    const long = `${'Creamy and light. '.repeat(3)}${'a'.repeat(30)} ${'b'.repeat(62)}`;
    await page.getByLabel('Description').fill(long);
    await expect(details(page).getByText('202 of 140')).toBeVisible();
    await button(page, 'Save').tap();
    await expect(details(page)).toContainText('Keep it to 34 characters, so that the price fits beside it.');
    await expect(details(page)).toContainText('Too long for a poster. It has room for two lines.');
    await expect(page.getByLabel('Weight')).toBeFocused();
    await checkPage(page);
    await page.getByLabel('Weight').fill('x'.repeat(34));
    await page.getByLabel('Description').fill(`${'a'.repeat(70)} ${'b'.repeat(69)}`);
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client)).weightLabel).toBe('x'.repeat(34));
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('an old text that is too long doesn’t stop her from changing the other one', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const weight = 'about 3,5 kg, enough for 24 slices ok';
    await set(client, { weight_label: weight, description: '' });
    await open(page);
    await card(page).tap();
    await expect(details(page)).toContainText('Posters show only the beginning.');
    await page.getByLabel('Description').fill('Creamy');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client)).description).toBe('Creamy');
    expect((await stored(client)).weightLabel).toBe(weight);
  });

  test('what she typed is not lost: closed by accident, or a reload', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { weight_label: '900 g' });
    await open(page);
    await card(page).tap();
    await page.getByLabel('Description').fill('Baked this morning');
    await page.goBack();
    await expect(details(page)).toHaveCount(0);
    await button(page, 'Undo').tap();
    await expect(page.getByLabel('Description')).toHaveValue('Baked this morning');
    await page.reload();
    await expect(page.getByLabel('Description')).toHaveValue('Baked this morning');
    await expect(page.getByLabel('Weight')).toHaveValue('900 g');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client)).description).toBe('Baked this morning');
    await stepGone(page);
    await page.reload();
    await expect(card(page)).toBeVisible();
    await expect(details(page)).toHaveCount(0);
  });

  test('Undo from another page goes back to the panel, with what she typed', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await open(page);
    await card(page).tap();
    await page.getByLabel('Weight').fill('2 kg');
    await page.goBack();
    await page.getByRole('link', { name: 'Pantry' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Pantry' })).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(page).toHaveURL('/menu');
    await expect(page.getByLabel('Weight')).toHaveValue('2 kg');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client)).weightLabel).toBe('2 kg');
  });

  test('a cake deleted elsewhere while its panel is open: she is told, and keeps her text', async ({ her: { page, client }, context }) => {
    needsChromium(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await seed(client, 'sample');
    await add(client, SIX.slice(0, 2));
    await open(page);
    // Nothing typed: only told.
    await card(page, 'Napoleon').tap();
    await set(client, { deleted_at: new Date().toISOString() }, 'Napoleon');
    await refresh(page);
    await expect(page.getByRole('alert')).toContainText('Napoleon was deleted on another device.');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await card(page).tap();
    await page.getByLabel('Weight').fill('2 kg');
    await page.getByLabel('Description').fill('Baked this morning');
    await set(client, { deleted_at: new Date().toISOString() });
    await refresh(page);
    const gone = page.getByRole('dialog', { name: 'Basque cheesecake was deleted on another device' });
    await expect(gone).toContainText('2 kg');
    await expect(gone).toContainText('Baked this morning');
    await checkPage(page);
    await button(page, 'Copy my text').tap();
    await expect(button(page, 'Copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('2 kg\nBaked this morning');
    await button(page, 'Close').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('what she types survives a killed browser, and goes when she signs out', async ({ her: { page, client, account } }, info) => {
    await seed(client, 'sample');
    await set(client, { weight_label: '' });
    await open(page);
    const start = await killable(page, info.outputPath('browser'));
    const first = await start();
    await first.page.goto(`${info.project.use.baseURL}/menu`);
    await card(first.page).click();
    await first.page.getByLabel('Description').fill('Half a sent');
    await expect.poll(() => inDatabase(first.page, 'fofa-menu-text', 'texts')).toContain('Half a sent');
    await first.kill();
    const second = await start();
    await second.page.goto(`${info.project.use.baseURL}/menu`);
    await expect(second.page.getByLabel('Description')).toHaveValue('Half a sent');
    // Signing out names it, and leaves nothing.
    await second.page.goto(`${info.project.use.baseURL}/settings`);
    await second.page.getByRole('button', { name: 'Sign out' }).click();
    await expect(second.page.getByRole('dialog', { name: 'Unsaved changes' })).toContainText(CAKE);
    await second.page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
    await expect(second.page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    expect(await inDatabase(second.page, 'fofa-menu-text', 'texts')).not.toContain('Half a sent');
    expect(await second.page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('Half a sent');
    expect(account.id).toBeTruthy();
    await second.kill();
  });

  test('nothing chosen: it says what to do', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: false });
    await open(page);
    await expect(make(page)).toHaveText('Make posters');
    await make(page).tap();
    await expect(page.getByText('Choose at least one cake.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // She has: nothing contradicts her.
    await toggle(page).tap();
    await expect(page.getByText('Choose at least one cake.')).toHaveCount(0);
  });

  test('a cake without a price can’t go on a poster, and she is told', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await seed(client, 'sample');
    await add(client, SIX.slice(0, 1));
    const cake = await stored(client);
    await saveCake(client, { ...cake, onMenu: true, lines: cake.lines.map((line) => (line.unit === 'piece' ? { ...line, amount: null } : line)) });
    await open(page);
    await expect(card(page)).not.toContainText('€');
    await expect(card(page)).toContainText('Finish the recipe first.');
    await expect(make(page)).toHaveText('Make 1 poster');
    await make(page).tap();
    await expect(posters(page)).toContainText('Basque cheesecake isn’t on it. Finish the recipe first.');
    await expect(pictures(page)).toHaveCount(1);
    const text = await drawn(page);
    expect(text).toContain('Lemon cake');
    expect(text).not.toContain(CAKE);
    await page.goBack();
    // Off she can always take it. On again only with a price.
    await toggle(page).tap();
    await expect(toggle(page)).not.toBeChecked();
    await toggle(page).tap();
    await expect(page.getByRole('status').filter({ hasText: 'Finish the recipe first.' })).toBeVisible();
    await expect(toggle(page)).not.toBeChecked();
  });

  test('a refused switch goes back and says so', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: false });
    await open(page);
    await page.route(SAVE, (route) => route.fulfill({ status: 400, json: { code: '23514', message: 'no' } }));
    await toggle(page).tap();
    await expect(page.getByRole('alert')).toContainText('Couldn’t change Basque cheesecake. Try again.');
    await expect(toggle(page)).not.toBeChecked();
    // She has heard about it, and nothing is left behind.
    await page.reload();
    await expect(toggle(page)).not.toBeChecked();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('link', { name: 'Cakes' }).tap();
    await expect(main(page).getByRole('link').filter({ hasText: CAKE })).toBeVisible();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    await page.unroute(SAVE);
    await page.getByRole('link', { name: 'Menu' }).tap();
    await toggle(page).tap();
    await expect.poll(async () => (await stored(client)).onMenu).toBe(true);
  });

  test('a refused text is still in the form', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { weight_label: '900 g' });
    await open(page);
    await page.route(SAVE, (route) => route.fulfill({ status: 400, json: { code: '23514', message: 'no' } }));
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await button(page, 'Save').tap();
    await expect(page.getByRole('alert')).toContainText('Couldn’t save the text of Basque cheesecake. Open it to try again.');
    await expect(card(page)).toContainText('900 g');
    await expect(card(page)).toContainText('Text not saved');
    await page.unroute(SAVE);
    await card(page).tap();
    await expect(page.getByLabel('Weight')).toHaveValue('1,2 kg');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client)).weightLabel).toBe('1,2 kg');
    await expect(card(page)).not.toContainText('Text not saved');
    await stepGone(page);
    await page.goto('/');
    await expect(main(page).getByRole('link').filter({ hasText: CAKE })).toBeVisible();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
  });

  test('“Text not saved” goes away when she puts the old text back', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { weight_label: '900 g' });
    await open(page);
    await page.route(SAVE, (route) => route.fulfill({ status: 400, json: { code: '23514', message: 'no' } }));
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await button(page, 'Save').tap();
    await expect(card(page)).toContainText('Text not saved');
    await card(page).tap();
    await page.getByLabel('Weight').fill('900 g');
    await button(page, 'Save').tap();
    await expect(card(page)).not.toContainText('Text not saved');
    await page.getByRole('link', { name: 'Cakes' }).tap();
    await expect(main(page).getByRole('link').filter({ hasText: CAKE })).toBeVisible();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    await expect(page.getByText(/^Couldn’t save your change/)).toHaveCount(0);
  });

  test('changed on another device: what she didn’t touch stays, and nothing is asked', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: false, weight_label: '900 g' });
    await open(page);
    await expect(toggle(page)).toBeVisible();
    // Through the function, so that it gets a new version.
    await saveCake(client, { ...await stored(client), myPrice: 70, description: 'From the tablet' });
    // The answer to the first comes after the last.
    let answer = () => {};
    const tapped = new Promise<void>((done) => { answer = done; });
    await page.route(SAVE, async (route) => { await tapped; await route.continue(); });
    await toggle(page).tap();
    await toggle(page).tap();
    await toggle(page).tap();
    await expect(toggle(page)).toBeChecked();
    answer();
    await expect.poll(async () => { const { onMenu, myPrice, description } = await stored(client); return [onMenu, myPrice, description]; })
      .toEqual([true, 70, 'From the tablet']);
    // And it stays so: no older tap arrives later.
    await page.waitForTimeout(700);
    expect((await stored(client)).onMenu).toBe(true);
    await expect(card(page)).toContainText('70,00 €');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  for (const [answer, weight] of [['Use mine', '1,2 kg'], ['Use the other', '1 kg']] as const) {
    test(`the same text changed on both devices: ${answer}`, async ({ her: { page, client } }) => {
      await seed(client, 'sample');
      await set(client, { weight_label: '900 g', description: '' });
      await open(page);
      await card(page).tap();
      await saveCake(client, { ...await stored(client), weightLabel: '1 kg' });
      await page.getByLabel('Weight').fill('1,2 kg');
      await page.getByLabel('Description').fill('Creamy');
      await button(page, 'Save').tap();
      const question = page.getByRole('dialog', { name: 'Which one is right?' });
      await expect(question).toBeVisible();
      // Both in full, to read before she chooses.
      await expect(question).toContainText('Yours');
      await expect(question.getByText('1,2 kg', { exact: true })).toBeVisible();
      await expect(question.getByText('1 kg', { exact: true })).toBeVisible();
      expect((await stored(client)).weightLabel).toBe('1 kg');
      await checkPage(page);
      await button(page, answer).tap();
      await expect.poll(async () => { const { weightLabel, description } = await stored(client); return [weightLabel, description]; })
        .toEqual([weight, 'Creamy']);
      await expect(question).toHaveCount(0);
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  }

  test('an unfinished recipe keeps what she changes here', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: false, weight_label: '', description: '' });
    const before = await stored(client);
    await page.goto(`/cakes/${before.id}/edit`);
    await page.getByRole('textbox', { name: 'Cake', exact: true }).fill('Basque cheesecake XL');
    await page.goBack();
    await page.goto('/menu');
    await toggle(page).tap();
    await toggle(page).tap();
    await toggle(page).tap();
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await page.getByLabel('Description').fill('Creamy');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client)).description).toBe('Creamy');
    await stepGone(page);
    await page.goto(`/cakes/${before.id}/edit`);
    await expect(page.getByRole('heading', { name: /You have unsaved changes to Basque cheesecake XL/ })).toBeVisible();
    await expect(page.getByText('The cake was changed after that')).toHaveCount(0);
    await button(page, 'Continue').tap();
    await expect(page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue('Basque cheesecake XL');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client, 'Basque cheesecake XL'))?.name).toBe('Basque cheesecake XL');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await stored(client, 'Basque cheesecake XL')).toMatchObject({ onMenu: true, weightLabel: '1,2 kg', description: 'Creamy', lines: before.lines });
  });

  test('without a connection she can look, make posters, and changes nothing', async ({ her: { page, client }, context }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: true, weight_label: '900 g' });
    await open(page);
    await kept(page, CAKE);
    // The letters of the poster are on this phone once she has seen one.
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(1);
    await page.goBack();
    await context.setOffline(true);
    await expect(toggle(page)).toBeDisabled();
    await card(page).tap();
    await expect(details(page)).toContainText('You’re offline. You can look, and change it later.');
    await expect(page.getByLabel('Weight')).not.toBeEditable();
    await checkPage(page);
    await page.goBack();
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(1);
    await page.goBack();
    await context.setOffline(false);
    await expect(toggle(page)).toBeEnabled();
  });

  test('the signal goes while she types: it is kept, and saved when it returns', async ({ her: { page, client }, context }) => {
    await seed(client, 'sample');
    await open(page);
    await card(page).tap();
    await page.getByLabel('Weight').fill('2 kg');
    await context.setOffline(true);
    await button(page, 'Save').tap();
    await expect(card(page)).toContainText('2 kg');
    // What she has begun she can take back.
    await expect(toggle(page)).toBeEnabled();
    await context.setOffline(false);
    await expect.poll(async () => (await stored(client)).weightLabel, { timeout: 15_000 }).toBe('2 kg');
  });
});

test.describe('on a slow connection, her other work on the same cake is never lost', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  /** Saves wait until the returned function is called. `first`: what becomes of the first one. */
  async function hold(page: Page, first: 'sent' | 'refused' = 'sent') {
    let open = () => {};
    const opened = new Promise<void>((done) => { open = done; });
    let count = 0;
    await page.route(SAVE, async (route) => {
      const isFirst = (count += 1) === 1;
      await opened;
      if (isFirst && first === 'refused') await route.fulfill({ status: 400, json: { code: '23514', message: 'no' } }).catch(() => {});
      else await route.continue().catch(() => {});
    });
    return open;
  }
  const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name });

  for (const how of ['taps the switch twice', 'taps the switch three times', 'saves a weight'] as const) {
    test(`a new price that another device changed too, and then she ${how}: she is asked`, async ({ her: { page, client } }) => {
      await seed(client, 'sample');
      await set(client, { on_menu: false, weight_label: '900 g' });
      await page.goto('/');
      await main(page).getByRole('link').filter({ hasText: CAKE }).tap();
      const field = page.getByLabel('What will you charge?');
      await expect(field).toBeEditable();
      const release = await hold(page);
      await field.fill('70');
      await field.press('Enter');
      await saveCake(client, { ...await stored(client), myPrice: 80 });
      await button(page, 'Back').tap();
      await tab(page, 'Menu').tap();
      await expect(card(page)).toContainText('70,00 €');
      if (how === 'saves a weight') {
        await card(page).tap();
        await page.getByLabel('Weight').fill('1,2 kg');
        await button(page, 'Save').tap();
      } else {
        for (let tap = 0; tap < (how.endsWith('twice') ? 2 : 3); tap += 1) await toggle(page).tap();
      }
      release();
      const question = page.getByRole('dialog', { name: 'Which price is right?' });
      await expect(question).toBeVisible();
      await expect(button(page, 'Other device: 80,00 €')).toBeVisible();
      // Until she answers, nobody's price is overwritten.
      expect((await stored(client)).myPrice).toBe(80);
      await page.waitForTimeout(400);
      await button(page, 'My price: 70,00 €').tap();
      await expect.poll(async () => { const { myPrice, onMenu, weightLabel } = await stored(client); return [myPrice, onMenu, weightLabel]; })
        .toEqual([70, how.endsWith('three times'), how === 'saves a weight' ? '1,2 kg' : '900 g']);
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  }

  test('a recipe that is refused, with a switch on top: the switch is saved, and the recipe is still there', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: false });
    const { id } = await stored(client);
    await page.goto(`/cakes/${id}/edit`);
    await page.getByRole('textbox', { name: 'Cake', exact: true }).fill('Basque XL');
    const release = await hold(page, 'refused');
    await button(page, 'Save').tap();
    await button(page, 'Cancel').tap();
    await button(page, 'Back').tap();
    await tab(page, 'Menu').tap();
    await toggle(page, 'Basque XL').tap();
    await expect(toggle(page, 'Basque XL')).toBeChecked();
    release();
    // Her switch stays, on the name that is stored.
    await expect.poll(async () => (await stored(client)).onMenu).toBe(true);
    await expect(toggle(page)).toBeChecked();
    // And she is told about her recipe, and finds it.
    await expect(page.getByText(/^Couldn’t save your change to Basque XL/)).toBeVisible();
    await button(page, 'Look at it').tap();
    await expect(page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue('Basque XL');
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client, 'Basque XL'))?.onMenu).toBe(true);
  });

  test('a menu change that arrives while she goes on with a recipe: nobody else is blamed, and both stay', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: false, weight_label: '900 g' });
    await open(page);
    const release = await hold(page);
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await button(page, 'Save').tap();
    await toggle(page).tap();
    await tab(page, 'Cakes').tap();
    await main(page).getByRole('link').filter({ hasText: CAKE }).tap();
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await page.getByRole('textbox', { name: 'Cake', exact: true }).fill('Basque XL');
    release();
    await expect.poll(async () => { const { weightLabel, onMenu } = await stored(client); return [weightLabel, onMenu]; }).toEqual(['1,2 kg', true]);
    await button(page, 'Save').tap();
    await expect.poll(async () => (await stored(client, 'Basque XL'))?.name).toBe('Basque XL');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await stored(client, 'Basque XL')).toMatchObject({ weightLabel: '1,2 kg', onMenu: true });
  });

  for (const how of ['while her panel is open', 'while Fofa is closed'] as const) {
    test(`a weight changed on another device ${how}: hers doesn’t go over it unseen`, async ({ her: { page, client } }) => {
      await seed(client, 'sample');
      await set(client, { weight_label: '900 g', description: '' });
      await open(page);
      await card(page).tap();
      await page.getByLabel('Weight').fill('1,2 kg');
      await saveCake(client, { ...await stored(client), weightLabel: '1 kg', description: 'Theirs' });
      if (how === 'while her panel is open') await refresh(page);
      else await page.reload();
      await expect(page.getByLabel('Weight')).toHaveValue('1,2 kg');
      await button(page, 'Save').tap();
      const question = page.getByRole('dialog', { name: 'Which one is right?' });
      await expect(question.getByText('1 kg', { exact: true })).toBeVisible();
      // Not about the description: she didn't touch it.
      await expect(question).not.toContainText('Theirs');
      await page.waitForTimeout(400);
      await button(page, 'Use the other').tap();
      await expect(card(page)).toContainText('1 kg');
      // Undo takes that back.
      await button(page, 'Undo').tap();
      await expect.poll(async () => { const { weightLabel, description } = await stored(client); return [weightLabel, description]; })
        .toEqual(['1,2 kg', 'Theirs']);
    });
  }

  test('a question waits until the panel she is typing in is closed, and until her finger is off', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await add(client, SIX.slice(0, 2));
    await set(client, { weight_label: '900 g' });
    await open(page);
    const release = await hold(page);
    await saveCake(client, { ...await stored(client), weightLabel: '1 kg' });
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await button(page, 'Save').tap();
    await card(page, 'Lemon cake').tap();
    await page.getByLabel('Weight').fill('2');
    release();
    await page.waitForTimeout(1200);
    const question = page.getByRole('dialog', { name: 'Which one is right?' });
    await expect(question).toHaveCount(0);
    await page.keyboard.type(' kg');
    await expect(page.getByLabel('Weight')).toHaveValue('2 kg');
    // Closed by Save, with the finger going on to a switch: that tap still counts.
    await button(page, 'Save').tap();
    const { x, y, width, height } = (await toggle(page, 'Napoleon').boundingBox())!;
    await page.touchscreen.tap(x + width / 2, y + height / 2);
    await expect(toggle(page, 'Napoleon')).not.toBeChecked();
    await expect(question).toBeVisible();
  });

  test('a question doesn’t open over the posters she is looking at', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { on_menu: true, weight_label: '900 g' });
    await open(page);
    const release = await hold(page);
    await saveCake(client, { ...await stored(client), weightLabel: '1 kg' });
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await button(page, 'Save').tap();
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(1);
    release();
    await page.waitForTimeout(1200);
    const question = page.getByRole('dialog', { name: 'Which one is right?' });
    await expect(question).toHaveCount(0);
    await page.goBack();
    await expect(question).toBeVisible();
  });

  test('a cake deleted elsewhere before her weight arrives: she can bring it back with it', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { weight_label: '900 g' });
    await open(page);
    const release = await hold(page);
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await button(page, 'Save').tap();
    await set(client, { deleted_at: new Date().toISOString() });
    release();
    const question = page.getByRole('dialog', { name: 'This cake was deleted on another device', exact: true });
    await expect(question).toContainText('You can bring Basque cheesecake back with your text.');
    await expect(question).toContainText('1,2 kg');
    await checkPage(page);
    await page.waitForTimeout(400);
    await button(page, 'Bring it back').tap();
    await expect(card(page)).toContainText('1,2 kg');
    await expect.poll(async () => (await stored(client))?.weightLabel).toBe('1,2 kg');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('a cake she deleted herself, and then Undo of its weight: nobody else is blamed', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await set(client, { weight_label: '900 g' });
    await open(page);
    const release = await hold(page);
    await card(page).tap();
    await page.getByLabel('Weight').fill('1,2 kg');
    await button(page, 'Save').tap();
    await tab(page, 'Cakes').tap();
    await main(page).getByRole('link').filter({ hasText: CAKE }).tap();
    await button(page, 'More actions').tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).tap();
    await expect(page.getByText('No cakes yet')).toBeVisible();
    await tab(page, 'Menu').tap();
    // Her weight arrives only now, and its message takes the place of the one about deleting.
    release();
    await expect(page.getByText(`${CAKE} saved`)).toBeVisible();
    await button(page, 'Undo').tap();
    const question = page.getByRole('dialog', { name: 'You deleted this cake', exact: true });
    await expect(question).toContainText('900 g');
    await expect(question).not.toContainText('another device');
    await checkPage(page);
    await page.waitForTimeout(400);
    await button(page, 'Bring it back').tap();
    await expect(card(page)).toContainText('900 g');
    await expect.poll(async () => (await stored(client))?.weightLabel).toBe('900 g');
  });

  for (const [now, says] of [
    [false, 'You can bring Basque cheesecake back and put it on the menu.'],
    [true, 'You can bring Basque cheesecake back and take it off the menu.'],
  ] as const) {
    test(`a switch on a cake deleted elsewhere: “${says.slice(37)}”`, async ({ her: { page, client } }) => {
      await seed(client, 'sample');
      await set(client, { on_menu: now });
      await open(page);
      const release = await hold(page);
      await toggle(page).tap();
      await set(client, { deleted_at: new Date().toISOString() });
      release();
      const question = page.getByRole('dialog', { name: 'This cake was deleted on another device' });
      await expect(question).toContainText(says);
      // As the question about a price: one button under the other, the one that keeps her change first.
      await arrived(page);
      const [yes, no] = [(await button(page, 'Bring it back').boundingBox())!, (await button(page, 'Leave it deleted').boundingBox())!];
      expect(no.y).toBeGreaterThanOrEqual(yes.y + yes.height + 8);
      expect(no.width).toBe(yes.width);
      await page.waitForTimeout(400);
      await button(page, 'Bring it back').tap();
      await expect.poll(async () => (await stored(client))?.onMenu).toBe(!now);
    });
  }

  test('two texts changed on both devices: one question after the other, and none overwrites the other', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await add(client, SIX.slice(0, 1));
    await set(client, { weight_label: '900 g' });
    await open(page);
    const release = await hold(page);
    for (const name of [CAKE, 'Lemon cake']) {
      await saveCake(client, { ...await stored(client, name), weightLabel: 'theirs' });
      await card(page, name).tap();
      await page.getByLabel('Weight').fill(`mine ${name[0]}`);
      await button(page, 'Save').tap();
    }
    release();
    const question = page.getByRole('dialog', { name: 'Which one is right?' });
    await expect(question).toContainText(CAKE);
    await expect(question).toContainText('mine B');
    // It is still there after a restart.
    await page.reload();
    await expect(question).toContainText(CAKE);
    await button(page, 'Use mine').tap();
    await expect(question).toContainText('Lemon cake');
    await page.waitForTimeout(400);
    await button(page, 'Use the other').tap();
    await expect(question).toHaveCount(0);
    await expect.poll(async () => (await stored(client)).weightLabel).toBe('mine B');
    expect((await stored(client, 'Lemon cake')).weightLabel).toBe('theirs');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('posters', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  test('six cakes make two posters, saved under the right names', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await sharing(page, false);
    await seed(client, 'sample');
    await add(client, SIX);
    await set(client, { on_menu: true });
    await open(page);
    await expect(make(page)).toHaveText('Make 2 posters');
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(2);
    await expect(posters(page).getByText('1 of 2')).toBeVisible();
    // This phone can't share files.
    await expect(page.getByRole('button', { name: /Share/ })).toHaveCount(0);
    const save = async () => {
      const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Save picture').tap()]);
      return { name: download.suggestedFilename(), size: readFileSync(await download.path()).length };
    };
    const first = await save();
    expect(first.name).toBe(`fofa-menu-${TODAY}-1.png`);
    await expect(button(page, 'Previous picture')).toBeDisabled();
    await button(page, 'Next picture').tap();
    await expect(posters(page).getByText('2 of 2')).toBeVisible();
    await expect(button(page, 'Next picture')).toBeDisabled();
    const second = await save();
    expect(second.name).toBe(`fofa-menu-${TODAY}-2.png`);
    expect(second.size).not.toBe(first.size);
    // Back closes them.
    await page.goBack();
    await expect(posters(page)).toHaveCount(0);
    await expect(page).toHaveURL('/menu');
  });

  test('three cakes on the menu and their poster shared: six taps from the cakes', async ({ her: { page, client } }) => {
    await sharing(page, true);
    await add(client, SIX.map((cake) => ({ ...cake, on_menu: false })));
    await page.goto('/');
    await page.evaluate(() => {
      const count = { taps: 0 };
      Object.assign(window, { count });
      window.addEventListener('click', () => { count.taps += 1; }, true);
    });
    await page.getByRole('link', { name: 'Menu' }).tap();
    for (const name of ['Lemon cake', 'Napoleon', 'Honey cake']) await toggle(page, name).tap();
    await make(page).tap();
    await button(page, 'Share').tap();
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    // The page, three switches, the posters, and Share.
    expect(await page.evaluate(() => (window as unknown as { count: { taps: number } }).count.taps)).toBe(6);
  });

  for (const price of [9, 148, 1234.5, 9999.99, 12345.67]) {
    test(`a price of ${price} is whole on the poster, whatever the weight`, async ({ her: { page, client } }) => {
      await watchDrawing(page);
      const words = 'about 2,5 kg, enough for 16 to 20 slices';
      await add(client, [...[0, 5, 28, 31, 32, 33, 34, 35, 36, 40].map((length) => ({ name: `L${length}`, on_menu: true, my_price: price, weight_label: words.slice(0, length) })),
        // Wider than other signs.
        { name: 'Wide', on_menu: true, my_price: price, weight_label: '🍰'.repeat(40) }]);
      await open(page);
      await make(page).tap();
      await expect(pictures(page)).toHaveCount(3);
      const lines = (await drawn(page)).split('\n');
      const priced = lines.filter((line) => line.includes('  ·  ') || /^[\d ]+,\d\d €$/.test(line));
      expect(priced).toHaveLength(11);
      const whole = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(price).replaceAll('\u00a0', ' ');
      expect(priced.filter((line) => !line.endsWith(whole))).toEqual([]);
      // One that fits is left alone, and she is told about the others.
      expect(priced.some((line) => line.startsWith(`${words.slice(0, 28).trimEnd()}  `) || line.startsWith(words.slice(0, 28)))).toBe(true);
      await expect(posters(page).getByText(/shortened to fit/)).toBeInViewport({ ratio: 0.98 });
      await expect(posters(page)).toContainText(/The text of (L40 and Wide|\d cakes) is shortened to fit/);
    });
  }

  test('a cake without costs and without a price isn’t sold for 0,00 €', async ({ her: { page, client } }) => {
    await add(client, [{ name: 'Nothing yet', on_menu: true, box: 0, energy: 0, labour_hours: 0 }, SIX[0]!]);
    await open(page);
    await expect(card(page, 'Nothing yet')).toContainText('Finish the recipe first.');
    await expect(card(page, 'Nothing yet')).not.toContainText('€');
    await make(page).tap();
    await expect(posters(page)).toContainText('Nothing yet isn’t on it.');
  });

  test('the posters are drawn again when something changes, and Share waits for it', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await sharing(page, true);
    await add(client, SIX);
    await open(page);
    await make(page).tap();
    await expect(button(page, 'Share')).toBeEnabled();
    const before = await seen(page);
    const release = await holdPictures(page);
    await set(client, { my_price: 55 }, 'Lemon cake');
    await refresh(page);
    await expect(button(page, 'Share')).toBeDisabled();
    await expect(button(page, 'Save picture')).toBeDisabled();
    await release();
    await expect(button(page, 'Share')).toBeEnabled();
    expect(await seen(page)).not.toEqual(before);
    expect(await drawn(page)).toContain('55,00 €');
    await button(page, 'Share').tap();
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    expect((await shared(page))[0]!.bytes).toEqual(await seen(page));
  });

  test('a tap shows a poster twice as wide as the screen, from its text on, with what is true by then', async ({ her: { page, client } }) => {
    await add(client, [...SIX, { name: 'Sixth', on_menu: true }]);
    await open(page);
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(2);
    await button(page, 'Look closer').first().tap();
    const large = page.getByRole('dialog', { name: 'Menu poster 1 of 2' });
    await expect(large).toBeVisible();
    const { x, y, width, height } = (await large.getByRole('img').boundingBox())!;
    expect(width).toBe(780);
    // It opens where the text begins, which is at 160 and 455 of 1080 × 1920.
    // Safari scrolls by whole pixels only.
    expect(Math.abs(x + (160 / 1080) * width - 24)).toBeLessThan(1);
    expect(Math.abs(y + (455 / 1920) * height - 24)).toBeLessThan(1);
    await checkPage(page);
    // It scrolls both ways, and two fingers may make it larger still.
    expect(await large.evaluate((dialog) => {
      const scroller = dialog.querySelector('[data-scroll]')!;
      return [scroller.scrollHeight > scroller.clientHeight, scroller.scrollWidth > scroller.clientWidth, getComputedStyle(scroller).touchAction];
    })).toEqual([true, true, 'auto']);
    const address = await large.getByRole('img').getAttribute('src');
    await set(client, { my_price: 77 }, 'Lemon cake');
    await refresh(page);
    await expect.poll(() => large.getByRole('img').getAttribute('src')).not.toBe(address);
    // Back goes to the panel, not away from it.
    await page.goBack();
    await expect(large).toHaveCount(0);
    await expect(posters(page)).toBeVisible();
    await page.goBack();
    await expect(posters(page)).toHaveCount(0);
  });

  test('Share comes back when the phone never answers', async ({ her: { page, client } }) => {
    await sharing(page, true);
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { configurable: true, value: () => new Promise(() => {}) }));
    await add(client, SIX);
    await open(page);
    await make(page).tap();
    await button(page, 'Share').tap();
    await expect(button(page, 'Share')).toBeDisabled();
    await expect(button(page, 'Share')).toBeEnabled({ timeout: 6000 });
  });

  test('swiping shows the next one', async ({ her: { page, client } }) => {
    await add(client, [...SIX, { name: 'Sixth', on_menu: true }]);
    await open(page);
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(2);
    await posters(page).getByRole('group', { name: 'Pictures' }).evaluate((strip) => strip.scrollTo({ left: strip.scrollWidth }));
    await expect(posters(page).getByText('2 of 2')).toBeVisible();
  });

  test('one poster has no number', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await add(client, SIX);
    await open(page);
    await expect(make(page)).toHaveText('Make 1 poster');
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(1);
    await expect(posters(page).getByText(/^\d+ of \d+$/)).toHaveCount(0);
    const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Save picture').tap()]);
    expect(download.suggestedFilename()).toBe(`fofa-menu-${TODAY}.png`);
  });

  test('exactly the pictures she sees are shared, all at once, and nothing leaves before', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await sharing(page, true);
    await seed(client, 'sample');
    await add(client, SIX);
    await set(client, { on_menu: true });
    await open(page);
    await expect(toggle(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    const sent: string[] = [];
    page.on('request', (request) => { if (request.method() !== 'GET') sent.push(request.url()); });
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(2);
    expect(await shared(page)).toEqual([]);
    await button(page, 'Share 2 pictures').tap();
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    const [one] = await shared(page);
    expect(one!.names).toEqual([`fofa-menu-${TODAY}-1.png`, `fofa-menu-${TODAY}-2.png`]);
    expect(one!.bytes).toEqual(await seen(page));
    // Only pictures: some apps would post a title as text.
    expect(one!.keys).toEqual(['files']);
    expect(sent).toEqual([]);
  });

  test('a double tap on “Make 1 poster” opens it, and doesn’t close or share it', async ({ her: { page, client } }) => {
    await sharing(page, true);
    await add(client, SIX);
    await open(page);
    const { x, y, width, height } = (await make(page).boundingBox())!;
    for (const pause of [60, 150, 250]) {
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await page.waitForTimeout(pause);
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await page.waitForTimeout(500);
      await expect(pictures(page)).toHaveCount(1);
      await page.goBack();
      await expect(posters(page)).toHaveCount(0);
    }
    expect(await shared(page)).toEqual([]);
  });

  for (const [error, says] of [['AbortError', false], ['NotAllowedError', true]] as const) {
    test(`sharing ends with ${error}`, async ({ her: { page, client } }) => {
      await sharing(page, true, error);
      await add(client, SIX);
      await open(page);
      await make(page).tap();
      await button(page, 'Share').tap();
      await expect.poll(async () => (await shared(page)).length).toBe(1);
      const alert = page.getByText('Couldn’t share it. Save the picture instead.');
      if (says) await expect(alert).toBeVisible();
      else {
        await page.waitForTimeout(300);
        await expect(alert).toHaveCount(0);
      }
      await expect(button(page, 'Share')).toBeEnabled();
    });
  }

  test('a drawing that fails says so, and works the next time', async ({ her: { page, client } }) => {
    await sharing(page, true);
    await add(client, SIX);
    await open(page);
    await expect(make(page)).toBeVisible();
    await page.route(/\.woff2?(\?|$)/, (route) => route.abort());
    await make(page).tap();
    await expect(posters(page).getByRole('alert')).toHaveText('Couldn’t draw the picture. Close this and try again.');
    for (const name of [/Share/, /Save picture/]) await expect(page.getByRole('dialog').getByRole('button', { name })).toHaveCount(0);
    await checkPage(page);
    await page.unroute(/\.woff2?(\?|$)/);
    await page.goBack();
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(1);
    await expect(button(page, 'Share')).toBeEnabled();
  });
});

test.describe('a ticket', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  const openCake = async (page: Page, name = CAKE) => {
    await page.goto('/');
    await main(page).getByRole('link').filter({ hasText: name }).tap();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  };

  test('two taps from the cake to a ticket on its way, without her costs', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await sharing(page, true);
    await seed(client, 'sample');
    await set(client, { weight_label: '1,2 kg', description: 'Burnt top, creamy middle.' });
    await openCake(page);
    await expect(page.getByRole('link', { name: 'Edit recipe' })).toBeVisible();
    const place = (await button(page, 'Ticket').boundingBox())!;
    await button(page, 'Ticket').tap();
    // As soon as the picture is there, and with the finger where it was: "Share" lies there too.
    await button(page, 'Share').tap();
    await arrived(page);
    const share = (await button(page, 'Share').boundingBox())!;
    expect(share.x).toBeLessThan(place.x + place.width);
    expect(place.x).toBeLessThan(share.x + share.width);
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    const [one] = await shared(page);
    expect(one!.names).toEqual(['fofa-basque-cheesecake.png']);
    expect(one!.bytes).toEqual(await seen(page));
    await expect(ticket(page).getByText(/^\d+ of \d+$/)).toHaveCount(0);

    const text = await drawn(page);
    for (const part of [CAKE, '1,2 kg', 'Burnt top, creamy middle.', '64,89 €']) expect(text).toContain(part);
    // Letter by letter, as they are spaced.
    const letters = text.replaceAll('\n', '');
    for (const part of ['18 CM TIN', '22 DEC 2026']) expect(letters).toContain(part);
    for (const cost of ['40,55', '24,34', '30,00', '8,25', 'keep', 'cost', '%']) expect(text).not.toContain(cost);

    const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Save picture').tap()]);
    expect(download.suggestedFilename()).toBe('fofa-basque-cheesecake.png');
    await page.goBack();
    await expect(ticket(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: CAKE })).toBeVisible();
  });

  test('a double tap on “Ticket” shares nothing, and a tap once she has seen it always counts', async ({ her: { page, client } }) => {
    await sharing(page, true);
    await page.addInitScript(() => {
      const at = { picture: 0, taps: [] as number[], shares: [] as number[] };
      Object.assign(window, { at });
      new MutationObserver(() => { if (!at.picture && document.querySelector('dialog img')) at.picture = performance.now(); })
        .observe(document, { childList: true, subtree: true });
      window.addEventListener('pointerdown', () => at.taps.push(performance.now()), true);
      const { share } = navigator;
      Object.defineProperty(navigator, 'share', { value: (data: ShareData) => { at.shares.push(performance.now()); return share(data); } });
    });
    await seed(client, 'sample');
    await openCake(page);
    await page.waitForTimeout(500);
    const { x, y, width, height } = (await button(page, 'Ticket').boundingBox())!;
    // Again and again in the same place, until one counts.
    await expect.poll(async () => {
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      return (await shared(page)).length;
    }, { intervals: [30] }).toBeGreaterThan(0);
    const { picture, taps, shares } = await page.evaluate(() => (window as unknown as { at: { picture: number; taps: number[]; shares: number[] } }).at);
    // One of them came when the picture was there and she can't have seen it yet.
    expect(taps.some((tap) => tap > picture && tap < picture + 240)).toBe(true);
    expect(shares[0]! - picture).toBeGreaterThanOrEqual(240);
    // The first one after that is the one that counted.
    const first = taps.find((tap) => tap > picture + 400);
    expect(first === undefined || shares[0]! < first + 100).toBe(true);
  });

  test('it has the price she is just typing', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await seed(client, 'sample');
    await openCake(page);
    await page.getByLabel('What will you charge?').fill('72');
    await button(page, 'Ticket').tap();
    await expect(pictures(page)).toHaveCount(1);
    expect(await drawn(page)).toContain('72,00 €');
    await expect.poll(async () => (await stored(client)).myPrice).toBe(72);
  });

  for (const wrong of ['0', '12abc', '-5']) {
    test(`none while the price field holds ${wrong}: the field says what to do`, async ({ her: { page, client } }) => {
      await seed(client, 'sample');
      await openCake(page);
      const field = page.getByLabel('What will you charge?');
      await field.fill(wrong);
      await button(page, 'Ticket').tap();
      await expect(field).toBeFocused();
      await expect(main(page).getByText(/^Enter a price/)).toBeVisible();
      await expect(ticket(page)).toHaveCount(0);
      // Put right, it works.
      await field.fill('72');
      await button(page, 'Ticket').tap();
      await expect(ticket(page)).toBeVisible();
    });
  }

  test('an open ticket follows the price', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await sharing(page, true);
    await seed(client, 'sample');
    await openCake(page);
    await button(page, 'Ticket').tap();
    await expect(button(page, 'Share')).toBeEnabled();
    const release = await holdPictures(page);
    await set(client, { my_price: 80 });
    await refresh(page);
    await expect(button(page, 'Share')).toBeDisabled();
    await release();
    await expect(button(page, 'Share')).toBeEnabled();
    expect(await drawn(page)).toContain('80,00 €');
    await button(page, 'Share').tap();
    await expect.poll(async () => (await shared(page)).length).toBe(1);
    expect((await shared(page))[0]!.bytes).toEqual(await seen(page));
  });

  test('a refused price doesn’t stay on an open ticket', async ({ her: { page, client } }) => {
    await watchDrawing(page);
    await seed(client, 'sample');
    await openCake(page);
    let refuse = () => {};
    const waits = new Promise<void>((done) => { refuse = done; });
    await page.route(SAVE, async (route) => { await waits; await route.fulfill({ status: 400, json: { code: '23514', message: 'no' } }); });
    await page.getByLabel('What will you charge?').fill('72');
    await button(page, 'Ticket').tap();
    await expect(pictures(page)).toHaveCount(1);
    expect(await drawn(page)).toContain('72,00 €');
    const old = await seen(page);
    refuse();
    await expect.poll(async () => (await seen(page))[0]).not.toBe(old[0]);
    await expect.poll(async () => (await seen(page))[0]).not.toBeNull();
    expect((await drawn(page)).split('\n').findLast((line) => line.endsWith('€'))).toBe('64,89 €');
  });

  test('a cake with problems can’t make one', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const cake = await stored(client);
    await saveCake(client, { ...cake, lines: cake.lines.map((line) => (line.unit === 'piece' ? { ...line, amount: null } : line)) });
    await openCake(page);
    await button(page, 'Ticket').tap();
    await expect(page.getByText('Finish the recipe first.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await checkPage(page);
    await button(page, 'Edit recipe').tap();
    await expect(page).toHaveURL(`/cakes/${cake.id}/edit`);
  });
});

test.describe('at twice the text size', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'sets its own sizes'));

  test('nothing is cut, and every button can be reached', async ({ her: { page, client } }) => {
    await page.setViewportSize({ width: 195, height: 422 });
    await sharing(page, true);
    await seed(client, 'sample');
    await add(client, [...SIX, { name: 'Chocolate and raspberry layer cake', on_menu: true, my_price: 1234.5, weight_label: 'about 3,5 kg, for 24 slices' }]);
    const nothingCut = async (where: string) => expect(await page.locator(where).evaluateAll((roots) => {
      const found: string[] = [];
      if (document.documentElement.scrollWidth > window.innerWidth) found.push('the page scrolls sideways');
      for (const element of roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>('*')])) {
        // The small title in the bar is cut on purpose: the button beside it matters more.
        if (element.closest('svg, [aria-label=Pictures], [data-bar] [aria-hidden]') || getComputedStyle(element).clipPath !== 'none') continue;
        if (![...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '')) continue;
        const { left, right, width } = element.getBoundingClientRect();
        if (width > 0 && (left < 0 || right > window.innerWidth)) found.push(`outside: ${element.textContent}`);
        if (element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== 'inline') found.push(`too narrow: ${element.textContent}`);
      }
      return found;
    })).toEqual([]);
    await open(page);
    await expect(cards(page)).toHaveCount(7);
    await nothingCut('main, header');
    // The word stays whole beside the switch.
    const lines = await cards(page).first().locator('[data-name]').evaluate((name) => Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight)));
    expect(lines).toBe(2);
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(page.locator('[data-collapsed]')).toBeVisible();
    await nothingCut('main, [data-bar]');
    await page.evaluate(() => window.scrollTo(0, 0));
    await card(page, 'Chocolate and raspberry').tap();
    await nothingCut('dialog');
    await button(page, 'Save').scrollIntoViewIfNeeded();
    await expect(button(page, 'Save')).toBeInViewport({ ratio: 0.99 });
    await page.goBack();
    await make(page).tap();
    await expect(pictures(page)).toHaveCount(2);
    await nothingCut('dialog');
    for (const name of ['Share 2 pictures', 'Save picture']) {
      await button(page, name).scrollIntoViewIfNeeded();
      await expect(button(page, name)).toBeInViewport({ ratio: 0.99 });
    }
    await page.goto('/');
    await main(page).getByRole('link').filter({ hasText: CAKE }).tap();
    await expect(button(page, 'Ticket')).toBeVisible();
    // The end of the page can be read above the two buttons.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const end = (await page.getByText('Your time is already counted in the costs.').boundingBox())!;
    const bar = (await page.locator('[data-actions]').boundingBox())!;
    expect(end.y + end.height).toBeLessThanOrEqual(bar.y);
    await button(page, 'Ticket').tap();
    await expect(pictures(page)).toHaveCount(1);
    await nothingCut('dialog');
  });
});
