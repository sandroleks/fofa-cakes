// The cake list and the price screen.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import { LEGACY_STORAGE_KEY } from '../../src/import/legacy';
import { expireSession, kept, onDevice } from './device';
import { expect, seed, test } from './session';

const CAKE = 'Basque cheesecake';
const SAVE = '**/rest/v1/rpc/save_cake';

const row = (page: Page, name = CAKE) => page.getByRole('main').getByRole('link').filter({ hasText: name });
const field = (page: Page) => page.getByLabel('What will you charge?');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The suggested prices. The one in use is pressed. */
const chip = (page: Page, name: string) => page.getByRole('group', { name: 'Suggested' }).getByRole('button', { name, exact: true });
const inUse = (page: Page) => page.getByRole('group', { name: 'Suggested' }).getByRole('button', { pressed: true });
const panel = (page: Page) => page.getByRole('region', { name: 'What you keep' });
const SAVED = 'Price saved';
const main = (page: Page) => page.getByRole('main');
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const find = (page: Page) => page.getByRole('searchbox', { name: 'Find a cake' });

const stored = async (client: SupabaseClient, name = CAKE) =>
  (await loadWorkspace(client)).cakes.find((cake) => cake.name === name)!;
const price = async (client: SupabaseClient) => (await stored(client)).myPrice;

async function setPrice(client: SupabaseClient, value: number | null) {
  const { error } = await client.from('cakes').update({ my_price: value }).eq('name', CAKE);
  if (error) throw error;
}

async function addCakes(client: SupabaseClient, names: string[]) {
  const { error } = await client.from('cakes').insert(names.map((name, index) => ({
    name, type: 'cake', box: 1.5, energy: 0.8, delivery: 0, labour_hours: 1 + (index % 7) / 2, markup: 60, position: index + 10,
  })));
  if (error) throw error;
}

/** Counts the prices that are sent. */
function countSaves(page: Page) {
  const count = { saves: 0 };
  page.on('request', (request) => { if (request.url().includes('save_cake') && request.method() === 'POST') count.saves += 1; });
  return count;
}

/** Prices are sent, and answered only once the gate opens. */
async function hold(page: Page) {
  let open = () => {};
  const opened = new Promise<void>((done) => { open = done; });
  await page.route(SAVE, async (route) => { await opened; await route.continue().catch(() => {}); });
  return { open };
}

async function open(page: Page, client: SupabaseClient, myPrice: number | null = null) {
  await seed(client, 'sample');
  if (myPrice !== null) await setPrice(client, myPrice);
  await page.goto('/');
  await row(page).click();
  await expect(h1(page, CAKE)).toBeVisible();
  await expect(field(page)).toBeEditable();
}

/** Nothing sticks out sideways, and axe finds nothing. */
async function checkPage(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  // Half-way through appearing, a panel has less contrast.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

/** Another phone sets the price while this one shows the page. */
const elsewhere = (client: SupabaseClient, value: number) => setPrice(client, value);

async function deleteElsewhere(client: SupabaseClient) {
  const { error } = await client.from('cakes').update({ deleted_at: new Date().toISOString() }).eq('name', CAKE);
  if (error) throw error;
}

/** She looks at the app again, and it reads everything anew. */
async function refresh(page: Page) {
  const read = page.waitForResponse('**/rest/v1/cakes*');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await read;
  await page.waitForTimeout(300);
}

test.describe('on every size', () => {
  test('the list shows each cake with its drawing, its price and what she keeps', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await expect(row(page)).toContainText('64,89 €');
    // The shown price less the shown cost: 64,89 − 40,55.
    await expect(row(page)).toContainText('You keep 24,34 €');
    await expect(row(page).locator('svg')).toBeVisible();
    await expect(find(page)).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Show' })).toHaveCount(0);
    await checkPage(page);
  });

  test('a cake shows its suggested price and its costs, the largest first', async ({ her: { page, client } }) => {
    await open(page, client);
    await expect(field(page)).toHaveValue('64,89');
    await expect(main(page)).toContainText('Cheesecake, 18 cm tin');
    await expect(inUse(page)).toHaveText(['64,89 €']);
    await expect(chip(page, '65 €')).toHaveAttribute('aria-pressed', 'false');
    await expect(panel(page)).toContainText('You keep 24,34 €');
    await expect(panel(page).getByRole('img', { name: 'You keep 38 percent of the price' })).toBeVisible();
    const costs = page.getByRole('region', { name: 'What it costs you' });
    await expect(costs.getByRole('term')).toHaveText(['Your time, 2,5 h', 'Ingredients', 'Box and energy', 'Total cost']);
    await expect(costs.getByRole('definition')).toHaveText(['30,00 €', '8,25 €', '2,30 €', '40,55 €']);
    await expect(costs).toContainText('Your time is already counted in the costs.');
    await checkPage(page);

    await page.getByRole('link', { name: 'Edit recipe' }).click();
    await expect(page).toHaveURL(/\/cakes\/[\w-]+\/edit$/);
    await expect(page.getByLabel('Cake name')).toHaveValue(CAKE);
    await page.goBack();
    await expect(field(page)).toBeVisible();
  });

  test('forty cakes with long names stay lined up', async ({ her: { page, client } }) => {
    const names = Array.from({ length: 40 }, (_, i) =>
      `${i + 1} ${['Chocolate and raspberry layer cake with pistachio cream', 'Bolo de cenoura com cobertura de chocolate', 'Supercalifragilisticexpialidocious-Geburtstagstorte', 'Tiramisu'][i % 4]}`);
    await addCakes(client, names);
    await page.goto('/');
    const rows = main(page).getByRole('link');
    await expect(rows).toHaveCount(40);
    const cards = await rows.evaluateAll((links) => links.map((link) => {
      const card = link.getBoundingClientRect();
      const box = (what: string) => link.querySelector(what)!.getBoundingClientRect();
      const [name, price, bar] = [box('[data-name]'), box('[data-price]'), box('[data-share]')];
      return {
        // The same drawing size everywhere, whatever a cake costs.
        name: Math.round(name.left - card.left), price: Math.round(card.right - price.right), bar: Math.round(bar.left - card.left),
        fits: link.scrollWidth <= link.clientWidth && card.right <= window.innerWidth && price.height < 40 && price.top >= name.bottom,
      };
    }));
    expect(cards.filter((card) => !card.fits)).toEqual([]);
    // Names, prices and bars line up from card to card.
    for (const edge of ['name', 'price', 'bar'] as const) expect(new Set(cards.map((card) => card[edge])).size).toBe(1);
    await checkPage(page);

    // She comes back to where she was.
    await rows.nth(30).scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await rows.nth(30).click();
    await expect(field(page)).toBeVisible();
    await checkPage(page);
    await page.goBack();
    await expect(rows).toHaveCount(40);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
  });

  test('an incomplete cake says what is missing, and shows no price', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const cake = await stored(client);
    await saveCake(client, { ...cake, lines: cake.lines.map((line) => (line.unit === 'piece' ? { ...line, amount: null } : line)) });
    await page.goto('/');
    await expect(row(page)).toContainText('Needs an amount');
    await expect(row(page)).not.toContainText('€');
    await expect(row(page)).not.toContainText('You keep');
    await checkPage(page);
    await row(page).click();
    await expect(main(page)).toContainText('Needs an amount');
    await expect(main(page)).toContainText('Eggs M · dozen');
    await expect(main(page)).not.toContainText('€');
    await expect(main(page)).not.toContainText('You keep');
    await expect(field(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Edit recipe' })).toBeVisible();
    await checkPage(page);
  });

  test('the first visit: no cakes, and the first step', async ({ her: { page } }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'No cakes yet' })).toBeVisible();
    await expect(page.getByText('Add your first cake to see what it costs and what to charge.')).toBeVisible();
    // There is nothing to move on a new phone.
    await expect(page.getByText('Move old data')).toHaveCount(0);
    await checkPage(page);
    await page.getByRole('link', { name: 'Add cake' }).click();
    await expect(page).toHaveURL('/cakes/new');
    await expect(page.getByLabel('Cake name')).toBeFocused();
    await checkPage(page);
  });

  test('a price changed on another device too: she chooses between the two prices', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const [choice, mine, theirs, ends] of [
      ['My price: 72,00 €', '72', 70, 72],
      ['Other device: 71,00 €', '66', 71, 71],
    ] as const) {
      await field(page).fill(mine);
      await elsewhere(client, theirs);
      await field(page).press('Enter');
      const sheet = page.getByRole('dialog', { name: 'Which price is right?' });
      await expect(sheet).toContainText(`The price of ${CAKE} was also changed on another device.`);
      await expect(sheet.getByRole('button', { name: `My price: ${mine},00 €`, exact: true })).toBeVisible();
      await expect(sheet.getByRole('button', { name: `Other device: ${theirs},00 €`, exact: true })).toBeVisible();
      await checkPage(page);
      await sheet.getByRole('button', { name: choice, exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await expect(field(page)).toHaveValue(`${ends},00`);
      await expect.poll(() => price(client)).toBe(ends);
    }
  });

  test('the message about a saved price lies over the drawing, and never over the answer', async ({ her: { page, client } }, info) => {
    await open(page, client);
    const sizes = info.project.name === 'computer' ? [[1280, 800], [1024, 600]]
      : info.project.name === 'small' ? [[360, 740], [360, 640]] : [[390, 844], [412, 915], [320, 568]];
    let next = 70;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width: width!, height: height! });
      await field(page).fill(String(next += 1));
      await field(page).press('Enter');
      await expect(panel(page)).toContainText(`${next - 41},45 €`);
      const undo = button(page, 'Undo');
      for (const top of [0, 60, 150, 215, 260, 9999]) {
        await page.evaluate((y) => window.scrollTo(0, y), top);
        // The bar follows a moment later.
        await page.waitForTimeout(120);
        const toast = (await undo.locator('..').boundingBox())!;
        expect(toast.y).toBeGreaterThanOrEqual(0);
        expect(toast.y).toBeLessThan(20);
        const solid = await page.locator('[data-bar][data-solid]').count() > 0;
        const bar = (await page.locator('[data-bar]').boundingBox())!;
        const apart = (box: { x: number; y: number; width: number; height: number }) =>
          box.y + box.height <= toast.y || box.y >= toast.y + toast.height
          || box.x + box.width <= toast.x || box.x >= toast.x + toast.width;
        const covered: string[] = [];
        for (const [name, part] of [
          ['the button', page.getByRole('link', { name: 'Edit recipe' })], ['Back', button(page, 'Back')],
          ['the card', h1(page, CAKE).locator('xpath=ancestor::section')], ['the answer', panel(page)],
        ] as const) {
          const box = (await part.boundingBox())!;
          // What has gone under the solid bar is hidden by that, not by the message.
          const seen = solid && (name === 'the card' || name === 'the answer')
            ? { ...box, y: Math.max(box.y, bar.y + bar.height), height: box.height - Math.max(0, bar.y + bar.height - box.y) } : box;
          if (seen.height > 0 && !apart(seen)) covered.push(`${name} at ${width}×${height}, scrolled ${top}`);
        }
        expect(covered).toEqual([]);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    // On the list it is above the navigation again.
    await button(page, 'Back').click();
    await expect(row(page)).toBeVisible();
    await expect.poll(async () => (await button(page, 'Undo').boundingBox())!.y).toBeGreaterThan(300);
  });
});

test.describe('the price', () => {
  // Behaviour, not layout: one screen size is enough.
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'phone', 'checked on the phone size');
  });

  test('typing one and pressing Enter saves it, and Undo takes it back', async ({ her: { page, client } }) => {
    await open(page, client);
    await field(page).tap();
    await page.keyboard.type('65');
    await page.keyboard.press('Enter');
    await expect(panel(page)).toContainText('You keep 24,45 €');
    await expect(page.getByRole('status')).toContainText(SAVED);
    await expect(field(page)).toHaveValue('65,00');
    await expect(field(page)).not.toBeFocused();
    await expect(inUse(page)).toHaveText(['65 €']);
    expect(await price(client)).toBe(65);
    await button(page, 'Undo').click();
    await expect(field(page)).toHaveValue('64,89');
    await expect(inUse(page)).toHaveText(['64,89 €']);
    await expect.poll(() => price(client)).toBeNull();
  });

  test('leaving the field saves too, and only a change is saved', async ({ her: { page, client } }) => {
    const count = countSaves(page);
    await open(page, client, 65);
    for (const same of ['65', '65,00', '65.0']) {
      await field(page).fill(same);
      await field(page).blur();
      await expect(field(page)).toHaveValue('65,00');
    }
    await field(page).focus();
    await field(page).blur();
    expect(count.saves).toBe(0);
    await field(page).fill('70');
    await field(page).blur();
    await expect(page.getByText(SAVED)).toBeVisible();
    expect(count.saves).toBe(1);
    expect(await price(client)).toBe(70);
  });

  test('a dot before three digits separates thousands', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const [text, value, shown] of [['1.200', 1200, '1200,00'], ['1.234,50 €', 1234.5, '1234,50'], ['12345', 12345, '12\u00a0345,00']] as const) {
      await field(page).fill(text);
      await field(page).press('Enter');
      await expect(field(page)).toHaveValue(shown);
      await expect.poll(() => price(client)).toBe(value);
    }
    // The panel writes thousands the same way, and there are still costs.
    await expect(panel(page)).toContainText('12 304,45 €');
    await expect(panel(page)).toContainText('99%');
  });

  test('everything follows each digit, and nothing is saved before she is done', async ({ her: { page, client } }) => {
    const count = countSaves(page);
    await open(page, client);
    const ring = () => page.locator('[data-ring]').evaluate((part) => {
      const { strokeDasharray, strokeDashoffset } = getComputedStyle(part);
      return Math.round((1 - parseFloat(strokeDashoffset) / parseFloat(strokeDasharray)) * 100);
    });
    await expect.poll(ring).toBe(38);
    await field(page).tap();
    await page.keyboard.type('8');
    await expect(panel(page)).toContainText('You lose 32,55 €');
    await expect.poll(ring).toBe(0);
    await expect(inUse(page)).toHaveCount(0);
    await page.keyboard.type('0');
    await expect(panel(page)).toContainText('You keep 39,45 €');
    await expect.poll(ring).toBe(49);
    await page.keyboard.type(',5');
    await expect(panel(page)).toContainText('You keep 39,95 €');
    await field(page).fill('');
    await expect(panel(page)).toContainText('You keep 24,34 €');
    await field(page).fill('80');
    expect(count.saves).toBe(0);
    expect(await price(client)).toBeNull();
    // Back without leaving the field first: what she typed counts.
    await page.goBack();
    await expect(row(page)).toContainText('80,00 €');
    await expect(row(page)).toContainText('You keep 39,45 €');
    await expect(page.getByText(`${CAKE}: price saved`)).toBeVisible();
    expect(await price(client)).toBe(80);
    expect(count.saves).toBe(1);
  });

  test('a price below the costs says what she loses, on both screens', async ({ her: { page, client } }) => {
    await open(page, client);
    await field(page).fill('30');
    await field(page).press('Enter');
    await expect(panel(page)).toContainText('You lose 10,55 €');
    await expect(main(page)).not.toContainText('You keep');
    await checkPage(page);
    await button(page, 'Back').click();
    await expect(row(page)).toContainText('30,00 €');
    await expect(row(page)).toContainText('You lose 10,55 €');
    await checkPage(page);
  });

  test('what can’t be a price is explained after she leaves, shows no result, and isn’t saved', async ({ her: { page, client } }) => {
    await open(page, client, 65);
    for (const [wrong, message] of [
      ['0', 'Enter a price above 0 €.'], ['abc', 'Enter a price like 65,00.'], ['-5', 'Enter a price above 0 €.'],
      ['6,,5', 'Enter a price like 65,00.'],
    ] as const) {
      await field(page).fill(wrong);
      await expect(page.getByText('Enter a price')).toHaveCount(0);
      await field(page).press('Enter');
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(field(page)).toHaveValue(wrong);
      await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(panel(page)).toHaveAttribute('data-keep', 'unknown');
      await expect(panel(page)).not.toContainText(/\d/);
      await expect(inUse(page)).toHaveCount(0);
      expect(await price(client)).toBe(65);
    }
    await checkPage(page);
    await chip(page, '64,89 €').click();
    await expect(page.getByText('Enter a price')).toHaveCount(0);
    await expect(field(page)).toHaveValue('64,89');
    await expect(panel(page)).toContainText('You keep 24,34 €');
    await expect.poll(() => price(client)).toBeNull();
  });

  test('the suggested chip and an empty field return to the suggested price', async ({ her: { page, client } }) => {
    await open(page, client, 72);
    await expect(inUse(page)).toHaveCount(0);
    await chip(page, '64,89 €').click();
    await expect(field(page)).toHaveValue('64,89');
    await expect(inUse(page)).toHaveText(['64,89 €']);
    await expect.poll(() => price(client)).toBeNull();

    await field(page).fill('70');
    await field(page).press('Enter');
    await expect.poll(() => price(client)).toBe(70);
    await field(page).fill('');
    await field(page).press('Enter');
    await expect(field(page)).toHaveValue('64,89');
    await expect.poll(() => price(client)).toBeNull();
  });

  test('a round price is one tap away, also while she types, and the row keeps its shape', async ({ her: { page, client } }) => {
    const count = countSaves(page);
    await open(page, client);
    const shape = async () => Promise.all(['64,89 €', '65 €'].map(async (name) => {
      const { x, width } = (await chip(page, name).boundingBox())!;
      return [Math.round(x), Math.round(width)];
    }));
    const before = await shape();
    await chip(page, '65 €').click();
    await expect(field(page)).toHaveValue('65,00');
    await expect(panel(page)).toContainText('You keep 24,45 €');
    await expect(inUse(page)).toHaveText(['65 €']);
    await expect.poll(() => price(client)).toBe(65);
    expect(await shape()).toEqual(before);

    await field(page).fill('70');
    expect(await shape()).toEqual(before);
    await field(page).press('Enter');
    await expect.poll(() => price(client)).toBe(70);
    count.saves = 0;
    await field(page).tap();
    await page.keyboard.type('9');
    await chip(page, '65 €').tap();
    await expect(field(page)).toHaveValue('65,00');
    await expect(field(page)).not.toBeFocused();
    await expect.poll(() => price(client)).toBe(65);
    expect(count.saves).toBe(1);
  });

  test('by keyboard, the focus stays on the chip she used', async ({ her: { page, client } }) => {
    await open(page, client);
    await chip(page, '65 €').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => price(client)).toBe(65);
    await expect(chip(page, '65 €')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(chip(page, '64,89 €')).toBeFocused();
    await page.keyboard.press('Space');
    await expect.poll(() => price(client)).toBeNull();
    await expect(chip(page, '64,89 €')).toBeFocused();
  });

  test('Escape brings the old price back', async ({ her: { page, client } }) => {
    const count = countSaves(page);
    await open(page, client, 72);
    for (const text of ['80', 'abc', '']) {
      await field(page).fill(text);
      await page.keyboard.press('Escape');
      await expect(field(page)).toHaveValue('72,00');
      await expect(panel(page)).toContainText('You keep 31,45 €');
    }
    await field(page).blur();
    await expect(field(page)).toHaveValue('72,00');
    expect(count.saves).toBe(0);
  });

  test('a save without an answer keeps the price on screen and claims nothing', async ({ her: { page, client } }) => {
    await open(page, client);
    const gate = await hold(page);
    await field(page).fill('65');
    await field(page).press('Enter');
    await expect(panel(page)).toContainText('You keep 24,45 €');
    await page.waitForTimeout(1500);
    await expect(page.getByText(SAVED)).toHaveCount(0);
    await expect(field(page)).toHaveValue('65,00');
    await button(page, 'Back').click();
    await expect(row(page)).toContainText('65,00 €');
    gate.open();
    // She is no longer on the cake, so the message names it.
    await expect(page.getByText(`${CAKE}: price saved`)).toBeVisible();
    expect(await price(client)).toBe(65);
  });

  test('the message names the cake once she has left it', async ({ her: { page, client } }) => {
    await open(page, client);
    await field(page).fill('65');
    await field(page).press('Enter');
    await expect(page.getByText(SAVED, { exact: true })).toBeVisible();
    await button(page, 'Back').click();
    await expect(page.getByText(`${CAKE}: price saved`, { exact: true })).toBeVisible();
    await button(page, 'Undo').click();
    await expect(row(page)).toContainText('64,89 €');
    await expect.poll(() => price(client)).toBeNull();
  });

  test('two quick prices are not a conflict with herself, and only the last one says it is saved', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.route(SAVE, async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue(); });
    await field(page).fill('65');
    await field(page).press('Enter');
    await field(page).fill('70');
    await field(page).press('Enter');
    let early = false;
    await expect.poll(async () => {
      early ||= (await price(client)) !== 70 && await page.getByText(SAVED).isVisible();
      return price(client);
    }, { intervals: [50] }).toBe(70);
    expect(early).toBe(false);
    await expect(page.getByText(SAVED)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(field(page)).toHaveValue('70,00');
  });

  for (const how of ['taps', 'taps, with the second save on its way']) {
    test(`Undo drops a half-typed price and never ends in a false conflict: she ${how}`, async ({ her: { page, client } }) => {
      await open(page, client);
      await field(page).fill('65');
      await field(page).press('Enter');
      await expect(page.getByText(SAVED)).toBeVisible();
      const gate = how === 'taps' ? null : await hold(page);
      await field(page).fill('70');
      // The second save leaves at the last moment before her tap.
      if (gate) await field(page).press('Enter');
      await button(page, 'Undo').tap();
      await expect(field(page)).toHaveValue('64,89');
      await expect(panel(page)).toContainText('You keep 24,34 €');
      gate?.open();
      await expect.poll(async () => (await stored(client)).version).toBeGreaterThanOrEqual(gate ? 4 : 3);
      await expect.poll(() => price(client)).toBeNull();
      // Long enough for a late answer to do harm.
      await page.waitForTimeout(500);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByText(SAVED)).toHaveCount(0);
      await expect(field(page)).toHaveValue('64,89');
      expect(await price(client)).toBeNull();
    });
  }

  test('Undo for one cake doesn’t stop the save of the price she types for another', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCakes(client, ['Lemon cake']);
    await page.goto('/');
    await row(page).tap();
    await field(page).fill('65');
    await field(page).press('Enter');
    await button(page, 'Back').tap();
    await row(page, 'Lemon cake').tap();
    await expect(h1(page, 'Lemon cake')).toBeVisible();
    await field(page).fill('50');
    await expect(page.getByText(`${CAKE}: price saved`)).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(field(page)).toHaveValue('50,00');
    await expect.poll(async () => (await stored(client, 'Lemon cake')).myPrice).toBe(50);
    await expect.poll(() => price(client)).toBeNull();
  });

  test('questions about two cakes come one after the other, and none is lost', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCakes(client, ['Lemon cake']);
    await page.goto('/');
    const gate = await hold(page);
    for (const [name, typed] of [[CAKE, '65'], ['Lemon cake', '50']] as const) {
      await row(page, name).tap();
      await expect(h1(page, name)).toBeVisible();
      await field(page).fill(typed);
      await button(page, 'Back').tap();
      await expect(row(page, name)).toContainText(`${typed},00 €`);
    }
    await elsewhere(client, 70);
    expect((await client.from('cakes').update({ my_price: 55 }).eq('name', 'Lemon cake')).error).toBeNull();
    gate.open();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText(CAKE);
    // Time for the second one to arrive.
    await page.waitForTimeout(600);
    await expect(sheet).toHaveCount(1);
    await expect(sheet).toContainText(CAKE);
    await sheet.getByRole('button', { name: /65,00 €/ }).tap();
    await expect(sheet).toContainText('Lemon cake');
    await sheet.getByRole('button', { name: /55,00 €/ }).tap();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => price(client)).toBe(65);
    await expect(row(page, 'Lemon cake')).toContainText('55,00 €');
    expect((await stored(client, 'Lemon cake')).myPrice).toBe(55);
  });

  test('a refused price goes back, with the reason, and leaves nothing behind', async ({ her: { page, client, account } }) => {
    await open(page, client);
    await page.route(SAVE, (route) => route.fulfill({
      status: 400, contentType: 'application/json', body: JSON.stringify({ code: '23514', message: 'refused' }),
    }));
    await field(page).fill('65');
    await field(page).press('Enter');
    await expect(page.getByRole('alert')).toHaveText(['Couldn’t save. Nothing was changed.']);
    await expect(field(page)).toHaveValue('64,89');
    await expect(panel(page)).toContainText('You keep 24,34 €');
    await expect(page.getByText(SAVED)).toHaveCount(0);
    await expect.poll(async () => (await onDevice(page)).includes(`${account.id}/${(await stored(client)).id}/`)).toBe(false);
  });

  test('a price changed elsewhere while she types is not overwritten', async ({ her: { page, client } }) => {
    await open(page, client);
    await field(page).fill('65');
    await elsewhere(client, 70);
    await refresh(page);
    await expect(field(page)).toHaveValue('65');
    await field(page).press('Enter');
    await expect(page.getByRole('dialog', { name: 'Which price is right?' })).toBeVisible();
    // Closing it without a choice keeps what is stored, and says how to get hers back.
    await page.keyboard.press('Escape');
    await expect(page.getByText('Kept 70,00 €')).toBeVisible();
    await expect(field(page)).toHaveValue('70,00');
    await button(page, 'Undo').click();
    await expect(field(page)).toHaveValue('65,00');
    await expect.poll(() => price(client)).toBe(65);
  });

  test('when only something else was changed elsewhere, both changes stay and nothing is asked', async ({ her: { page, client } }) => {
    await open(page, client);
    await field(page).fill('65');
    const { error } = await client.from('cakes').update({ labour_hours: 3 }).eq('name', CAKE);
    expect(error).toBeNull();
    await field(page).press('Enter');
    await expect(page.getByText(SAVED)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(panel(page)).toContainText('You keep 18,45 €');
    expect(await stored(client)).toMatchObject({ myPrice: 65, labourHours: 3 });
  });

  test('a cake deleted on another device can be brought back with her price', async ({ her: { page, client } }) => {
    await open(page, client);
    await deleteElsewhere(client);
    await field(page).fill('65');
    await field(page).press('Enter');
    const sheet = page.getByRole('dialog', { name: 'This cake was deleted on another device' });
    await sheet.getByRole('button', { name: 'Bring it back' }).click();
    await expect(field(page)).toHaveValue('65,00');
    await expect.poll(async () => (await stored(client))?.myPrice).toBe(65);
  });

  test('bringing a deleted cake back never fails without a word', async ({ her: { page, client } }) => {
    await open(page, client);
    await deleteElsewhere(client);
    await field(page).fill('65');
    await field(page).press('Enter');
    await page.route('**/rest/v1/cakes*', (route) => (route.request().method() === 'PATCH'
      ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'no' }) })
      : route.continue()));
    await page.getByRole('dialog').getByRole('button', { name: 'Bring it back' }).click();
    await expect(page.getByRole('alert')).toContainText(`Couldn’t bring back ${CAKE}.`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('offline the price can be read but not changed', async ({ her: { page, client }, context }) => {
    await open(page, client, 65);
    await context.setOffline(true);
    await expect(field(page)).toHaveAttribute('readonly');
    await expect(chip(page, '64,89 €')).toBeDisabled();
    await expect(field(page)).toHaveValue('65,00');
    await context.setOffline(false);
    await expect(field(page)).toBeEditable();
  });

  test('a price typed as the connection drops survives going back, and is sent when it returns', async ({ her: { page, client }, context }) => {
    await open(page, client);
    await field(page).fill('65');
    await context.setOffline(true);
    await expect(field(page)).toHaveAttribute('readonly');
    await field(page).blur();
    await expect(main(page)).toContainText('Not saved yet. Fofa keeps trying.');
    await expect(field(page)).toHaveValue('65,00');
    await button(page, 'Back').click();
    await expect(row(page)).toContainText('65,00 €');
    expect(await price(client)).toBeNull();
    await context.setOffline(false);
    await expect.poll(() => price(client)).toBe(65);
    await expect(page.getByText(`${CAKE}: price saved`)).toBeVisible();
    await expect(row(page)).toContainText('65,00 €');
  });

  test('it also survives closing the app', async ({ her: { page, client }, context }) => {
    await open(page, client);
    await field(page).fill('65');
    await context.setOffline(true);
    await page.goBack();
    await expect(row(page)).toContainText('65,00 €');
    await expect.poll(async () => (await onDevice(page)).includes('"myPrice":65')).toBe(true);
    await page.close();
    await context.setOffline(false);
    const next = await context.newPage();
    await next.goto('/');
    await expect.poll(() => price(client)).toBe(65);
    await expect(row(next)).toContainText('65,00 €');
  });

  test('hiding the app saves the price she typed, but nothing that can’t be one', async ({ her: { page, client } }) => {
    await open(page, client);
    const hide = (state: string) => page.evaluate((visibility) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibility });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    }, state);
    await field(page).fill('abc');
    await hide('hidden');
    await hide('visible');
    await expect(page.getByText('Enter a price above 0 €.')).toHaveCount(0);
    await field(page).fill('65');
    await hide('hidden');
    await expect.poll(() => price(client)).toBe(65);
    await hide('visible');
    // She can go on typing where she was.
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('65');
    await page.keyboard.type(',5');
    await page.keyboard.press('Enter');
    await expect.poll(() => price(client)).toBe(65.5);
  });

  test('right after a start she can type before her session is confirmed', async ({ her: { page, client } }) => {
    await open(page, client);
    await kept(page, CAKE);
    await expireSession(page);
    let confirm = () => {};
    const held = new Promise<void>((done) => { confirm = done; });
    await page.route('**/auth/v1/token*', async (route) => { await held; await route.continue(); });
    await page.reload();
    await field(page).fill('65');
    await field(page).press('Enter');
    await expect(panel(page)).toContainText('You keep 24,45 €');
    await expect(main(page)).not.toContainText('Not saved yet.');
    expect(await price(client)).toBeNull();
    confirm();
    await expect(page.getByText(SAVED)).toBeVisible();
    expect(await price(client)).toBe(65);
  });

  test('with the keyboard open on a small phone she sees the field and what she keeps', async ({ her: { page, client } }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await open(page, client);
    // Even before she types, the whole amount is above the buttons.
    const amount = (await panel(page).locator('[data-amount]').boundingBox())!;
    expect(amount.y + amount.height).toBeLessThanOrEqual((await page.locator('[data-actions]').boundingBox())!.y);
    await field(page).tap();
    // The keyboard takes its room from the page (interactive-widget=resizes-content).
    await page.setViewportSize({ width: 360, height: 340 });
    await page.keyboard.type('65');
    const sees = async () => {
      const bar = (await page.locator('[data-bar]').boundingBox())!;
      const input = (await field(page).boundingBox())!;
      const keep = (await panel(page).boundingBox())!;
      return { field: input.y >= bar.y + bar.height, keep: keep.y + keep.height <= 340 };
    };
    await expect.poll(sees).toEqual({ field: true, keep: true });
    await expect(page.locator('[data-actions]')).toBeHidden();
    await checkPage(page);

    // Also under a name that pushes both far down.
    await page.setViewportSize({ width: 360, height: 640 });
    await field(page).press('Enter');
    const { error } = await client.from('cakes').update({ name: 'Three layer wedding cake with white chocolate, raspberries and pistachio cream' }).eq('name', CAKE);
    expect(error).toBeNull();
    await page.reload();
    await field(page).tap();
    await page.setViewportSize({ width: 360, height: 340 });
    await expect.poll(sees).toEqual({ field: true, keep: true });
  });
});

test.describe('at twice the text size', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'phone', 'sets its own sizes');
  });

  /** Every text is inside the screen and inside its box, and the page doesn't scroll sideways. */
  async function nothingCut(page: Page) {
    // The page's own idea of its width grows with what sticks out.
    const cut = await page.evaluate((screen) => {
      const found: string[] = [];
      if (document.documentElement.scrollWidth > screen) found.push('the page scrolls sideways');
      for (const element of document.querySelectorAll<HTMLElement>('main *, [data-actions] *, header *')) {
        // The filters scroll on their own, and the spoken amount is not drawn.
        if (element.closest('[role=group][aria-label=Show], svg') || getComputedStyle(element).clipPath !== 'none') continue;
        const own = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '');
        const drawn = own || element.hasAttribute('data-text') || element instanceof HTMLInputElement;
        if (!drawn) continue;
        const { left, right, width } = element.getBoundingClientRect();
        if (width === 0) continue;
        const what = element.textContent || (element as HTMLInputElement).value || element.dataset.text;
        const card = element.closest('section, main a')?.getBoundingClientRect();
        if (left < 0 || right > (card?.right ?? screen) + 0.5) found.push(`outside: ${what}`);
        if (element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== 'inline') found.push(`too narrow: ${what}`);
      }
      return found;
    }, page.viewportSize()!.width);
    expect(cut).toEqual([]);
  }

  /** As Android's text size setting does: every text twice as large, nothing else. */
  const enlarge = (page: Page) => page.evaluate(() => {
    const sizes = [...document.querySelectorAll<HTMLElement>('body, body *')].map((element) =>
      [element, parseFloat(getComputedStyle(element).fontSize)] as const);
    for (const [element, size] of sizes) {
      // The largest amounts and the name fit their letters to their room, which a fixed size would switch off.
      const fitted = element.closest('[style*="--letters"]');
      if (!fitted || (fitted.tagName === 'SECTION' && !element.closest('[data-amount]'))) element.style.fontSize = `${size * 2}px`;
    }
  });

  for (const how of ['zoomed to 200 %, 195 px wide', 'with letters twice as large, 390 px wide']) {
    test(`nothing is cut ${how}`, async ({ her: { page, client } }) => {
      const zoomed = how.startsWith('zoomed');
      if (zoomed) await page.setViewportSize({ width: 195, height: 422 });
      const check = async () => {
        if (!zoomed) await enlarge(page);
        await nothingCut(page);
      };
      await seed(client, 'sample');
      await addCakes(client, ['Chocolate and raspberry layer cake', 'Pavlova']);
      await client.from('cakes').update({ my_price: 1234.5 }).eq('name', 'Pavlova');
      await page.goto('/');
      await expect(row(page, 'Pavlova')).toBeVisible();
      await check();
      if (zoomed) {
        await row(page).click();
        await field(page).fill('72');
        await field(page).press('Enter');
        const undo = (await button(page, 'Undo').boundingBox())!;
        const toast = (await button(page, 'Undo').locator('..').boundingBox())!;
        expect(undo.x + undo.width).toBeLessThanOrEqual(toast.x + toast.width);
        expect(toast.x + toast.width).toBeLessThanOrEqual(195);
      }
      for (const name of [CAKE, 'Pavlova']) {
        await page.goto('/');
        await row(page, name).click();
        await expect(h1(page, name)).toBeVisible();
        await page.waitForTimeout(400);
        await check();
      }
    });
  }
});

test.describe('the list', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'phone', 'checked on the phone size');
  });

  test('more than eight cakes can be searched, accents or not', async ({ her: { page, client } }) => {
    const eight = ['Bolo de limão', 'Tiramisu', 'Plum cake', 'Apple tart', 'Carrot cake', 'Opera', 'Pavlova', 'Brownies'];
    await addCakes(client, eight);
    await page.goto('/');
    await expect(row(page, 'Tiramisu')).toBeVisible();
    await expect(find(page)).toHaveCount(0);
    await addCakes(client, ['Lemon pie']);
    await page.reload();
    await find(page).fill('limao');
    await expect(main(page).getByRole('link')).toHaveCount(1);
    await expect(row(page, 'Bolo de limão').locator('mark')).toHaveText('limão');

    // Coming back from the cake, the search is still there.
    await row(page, 'Bolo de limão').click();
    await expect(h1(page, 'Bolo de limão')).toBeVisible();
    await page.goBack();
    await expect(find(page)).toHaveValue('limao');
    await expect(main(page).getByRole('link')).toHaveCount(1);

    // Each word counts on its own.
    await find(page).fill('limao bol');
    await expect(row(page, 'Bolo de limão').locator('mark')).toHaveText(['Bol', 'limão']);

    await find(page).fill('xyz');
    await expect(page.getByText('No cake matches “xyz”.')).toBeVisible();
    await checkPage(page);
    await button(page, 'Show all').click();
    await expect(main(page).getByRole('link')).toHaveCount(9);
    await expect(find(page)).toHaveValue('');
    await find(page).fill('xyz');
    await button(page, 'Clear search').click();
    await expect(find(page)).toBeFocused();
    await expect(main(page).getByRole('link')).toHaveCount(9);
  });

  test('the filters show one type, stay while the app is open, and work together with the search', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCakes(client, ['Bolo de limão', 'Plum cake', 'Apple cake', 'Carrot cake', 'Opera', 'Lemon cake', 'Honey cake', 'Lemon mousse']);
    await client.from('cakes').update({ type: 'dessert' }).eq('name', 'Lemon mousse');
    await page.goto('/');
    const filter = (name: string) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true });
    const cards = main(page).getByRole('link');
    await expect(filter('All')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards).toHaveCount(9);
    await filter('Desserts').tap();
    await expect(filter('Desserts')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards).toHaveCount(1);
    await checkPage(page);

    // Still there after a cake, and after another page.
    await row(page, 'Lemon mousse').tap();
    await expect(h1(page, 'Lemon mousse')).toBeVisible();
    await page.goBack();
    await expect(cards).toHaveCount(1);
    await page.getByRole('link', { name: 'Pantry' }).tap();
    await expect(h1(page, 'Pantry')).toBeVisible();
    await page.getByRole('link', { name: 'Cakes', exact: true }).tap();
    await expect(filter('Desserts')).toHaveAttribute('aria-pressed', 'true');

    await find(page).fill('lemon');
    await expect(cards).toHaveCount(1);
    await filter('Cakes').tap();
    await expect(cards).toHaveText([/^Lemon cake/]);
    await filter('Cheesecakes').tap();
    await expect(page.getByText('No cheesecake matches “lemon”.')).toBeVisible();
    await button(page, 'Show all').tap();
    await expect(cards).toHaveCount(9);
    await expect(filter('All')).toHaveAttribute('aria-pressed', 'true');
  });

  test('the drawing and the name move to the cake and back, and nothing moves with less motion', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.addInitScript(() => {
      const started: string[][] = [];
      Object.assign(window, { started });
      const original = document.startViewTransition?.bind(document);
      if (!original) return;
      const names = () => [...document.querySelectorAll('*')].map((element) => getComputedStyle(element).viewTransitionName);
      document.startViewTransition = ((update: () => void) => {
        const found: string[] = [];
        started.push(found);
        return original(() => {
          const before = names();
          update();
          const after = names();
          found.push(...['cakes-picture', 'cakes-title', 'cakes-tint'].filter((name) =>
            before.filter((other) => other === name).length === 1 && after.filter((other) => other === name).length === 1));
        });
      }) as typeof document.startViewTransition;
    });
    const started = () => page.evaluate(() => (window as unknown as { started: string[][] }).started);
    await page.goto('/');
    await row(page).tap();
    await expect(field(page)).toBeVisible();
    await button(page, 'Back').tap();
    await expect(row(page)).toBeVisible();
    const both = ['cakes-picture', 'cakes-title', 'cakes-tint'];
    await expect.poll(started).toEqual([both, both]);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await row(page).tap();
    await expect(field(page)).toBeVisible();
    await field(page).fill('80');
    await expect(panel(page).locator('[data-text]')).toHaveAttribute('data-text', /^39,45/);
    expect(await started()).toHaveLength(2);
  });

  test('a row answers a press', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    const colour = () => row(page).evaluate((link) => getComputedStyle(link).backgroundColor);
    const { x, y, width, height } = (await row(page).boundingBox())!;
    const rest = await colour();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await expect.poll(colour, { timeout: 100, intervals: [10] }).not.toBe(rest);
    await page.mouse.move(1, 1);
    await page.mouse.up();
  });

  test('old data is offered under the list only while the phone holds some', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await expect(row(page)).toBeVisible();
    await expect(page.getByText('Move old data')).toHaveCount(0);
    await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [LEGACY_STORAGE_KEY, JSON.stringify({
      ingredients: [{ id: 'x', name: 'Salt', price: 1, amount: 1, unit: 'kg' }], recipes: [],
    })]);
    await page.reload();
    await expect(page.getByText('Found 0 cakes and 1 ingredient on this phone.')).toBeVisible();
    await button(page, 'Move to my account').click();
    await expect(page.getByText('Everything moved and matches.')).toBeVisible();
    await page.reload();
    await expect(row(page)).toBeVisible();
    await expect(page.getByText('Move old data')).toHaveCount(0);
  });

  test('a cake that isn’t there says so', async ({ her: { page } }) => {
    await page.goto('/cakes/11111111-1111-4111-8111-111111111111');
    await expect(h1(page, 'This cake isn’t here any more.')).toBeVisible();
    await main(page).getByRole('link', { name: 'Cakes' }).click();
    await expect(page).toHaveURL('/');
  });
});
