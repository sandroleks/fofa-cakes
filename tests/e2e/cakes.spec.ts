// The cake list and the price screen.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import { LEGACY_STORAGE_KEY } from '../../src/import/legacy';
import { expireSession, kept } from './device';
import { expect, seed, test } from './session';

const CAKE = 'Basque cheesecake';
const SAVE = '**/rest/v1/rpc/save_cake';

const row = (page: Page, name = CAKE) => page.getByRole('main').getByRole('link').filter({ hasText: name });
const field = (page: Page) => page.getByLabel('What will you charge?');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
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

test.describe('on every size', () => {
  test('the list shows each price and what she keeps', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await expect(row(page)).toContainText('64,89 €');
    await expect(row(page)).toContainText('You keep 24,33 €');
    await expect(find(page)).toHaveCount(0);
    await checkPage(page);
  });

  test('a cake shows its suggested price and its costs', async ({ her: { page, client } }) => {
    await open(page, client);
    await expect(field(page)).toHaveValue('64,89');
    await expect(main(page)).toContainText('This is the suggested price.');
    await expect(button(page, 'Use this')).toHaveCount(0);
    await expect(main(page)).toContainText('18 cm tin');
    await expect(main(page)).toContainText('It costs you 40,55 €');
    await expect(main(page)).toContainText('You keep 24,33 €');
    const cost = (name: string) => page.getByRole('term').filter({ hasText: name }).locator('xpath=following-sibling::dd[1]');
    await expect(cost('Ingredients')).toHaveText('8,25 €');
    await expect(cost('Box and energy')).toHaveText('2,30 €');
    await expect(cost('Your time, 2,5 h')).toHaveText('30,00 €');
    await expect(cost('Total cost')).toHaveText('40,55 €');
    await expect(cost('Delivery')).toHaveCount(0);
    await expect(main(page)).toContainText('Your time is already counted in the costs.');
    await checkPage(page);

    await page.getByRole('link', { name: 'Edit recipe' }).click();
    await expect(page).toHaveURL(/\/cakes\/[\w-]+\/edit$/);
    await expect(page.getByText('This comes next.')).toBeVisible();
    await page.goBack();
    await expect(field(page)).toBeVisible();
  });

  test('forty cakes with long names stay solid', async ({ her: { page, client } }) => {
    const names = Array.from({ length: 40 }, (_, i) =>
      `${i + 1} ${['Chocolate and raspberry layer cake with pistachio cream', 'Bolo de cenoura com cobertura de chocolate', 'Supercalifragilisticexpialidocious-Geburtstagstorte', 'Tiramisu'][i % 4]}`);
    await addCakes(client, names);
    await page.goto('/');
    const rows = main(page).getByRole('link');
    await expect(rows).toHaveCount(40);
    const bad = await rows.evaluateAll((links) => links.filter((link) => {
      const amounts = [...link.querySelectorAll('[data-amount]')].map((amount) => amount.getBoundingClientRect());
      const price = amounts.at(-1)!;
      const name = link.querySelector('[data-name]')!.getBoundingClientRect();
      return link.getBoundingClientRect().height < 76 || price.height > 40 || name.right > price.left
        || price.right > window.innerWidth - 16 || link.scrollWidth > link.clientWidth;
    }).map((link) => link.textContent));
    expect(bad).toEqual([]);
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
    await expect(page.getByLabel('Choose a backup file')).toBeVisible();
    await checkPage(page);
    await page.getByRole('link', { name: 'Add cake' }).click();
    await expect(page).toHaveURL('/cakes/new');
    await expect(page.getByText('This comes next.')).toBeVisible();
    await checkPage(page);
  });

  test('a cake changed on another device asks which price to use', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const [choice, mine, theirs, ends] of [
      ['Keep my version', '65', 70, 65],
      ['Use the other version', '66', 71, 71],
    ] as const) {
      await field(page).fill(mine);
      await elsewhere(client, theirs);
      await field(page).press('Enter');
      const sheet = page.getByRole('dialog', { name: 'This cake was changed on another device' });
      await expect(sheet).toContainText(`${mine},00 €`);
      await expect(sheet).toContainText(`${theirs},00 €`);
      await checkPage(page);
      await sheet.getByRole('button', { name: choice }).click();
      await expect(sheet).toHaveCount(0);
      await expect(field(page)).toHaveValue(`${ends},00`);
      await expect.poll(() => price(client)).toBe(ends);
    }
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
    await expect(main(page)).toContainText('You keep 24,45 €');
    await expect(page.getByRole('status')).toContainText('Price saved');
    await expect(field(page)).toHaveValue('65,00');
    await expect(field(page)).not.toBeFocused();
    expect(await price(client)).toBe(65);
    await button(page, 'Undo').click();
    await expect(field(page)).toHaveValue('64,89');
    await expect(main(page)).toContainText('This is the suggested price.');
    await expect.poll(() => price(client)).toBeNull();
  });

  test('leaving the field saves too, and only a change is saved', async ({ her: { page, client } }) => {
    let saves = 0;
    page.on('request', (request) => { if (request.url().includes('save_cake')) saves += 1; });
    await open(page, client, 65);
    for (const same of ['65', '65,00', '65.0']) {
      await field(page).fill(same);
      await field(page).blur();
      await expect(field(page)).toHaveValue('65,00');
    }
    await field(page).focus();
    await field(page).blur();
    expect(saves).toBe(0);
    await field(page).fill('70');
    await field(page).blur();
    await expect(page.getByText('Price saved')).toBeVisible();
    expect(saves).toBe(1);
    expect(await price(client)).toBe(70);
  });

  test('everything follows each digit, and nothing is saved before she is done', async ({ her: { page, client } }) => {
    let saves = 0;
    page.on('request', (request) => { if (request.url().includes('save_cake')) saves += 1; });
    await open(page, client);
    const share = () => page.locator('[data-share]').evaluate((bar) =>
      Math.round((bar.firstElementChild!.getBoundingClientRect().width / bar.getBoundingClientRect().width) * 100));
    await field(page).tap();
    await page.keyboard.type('8');
    await expect(main(page)).toContainText('You lose 32,55 €');
    await expect.poll(share).toBe(100);
    await page.keyboard.type('0');
    await expect(main(page)).toContainText('You keep 39,45 €');
    await expect.poll(share).toBe(50);
    await page.keyboard.type(',5');
    await expect(main(page)).toContainText('You keep 39,95 €');
    await field(page).fill('');
    await expect(main(page)).toContainText('You keep 24,33 €');
    await field(page).fill('80');
    expect(saves).toBe(0);
    expect(await price(client)).toBeNull();
    // Back without leaving the field first: what she typed counts.
    await page.goBack();
    await expect(row(page)).toContainText('80,00 €');
    await expect(row(page)).toContainText('You keep 39,45 €');
    await expect(page.getByText('Price saved')).toBeVisible();
    expect(await price(client)).toBe(80);
    expect(saves).toBe(1);
  });

  test('a price below the costs says what she loses, on both screens', async ({ her: { page, client } }) => {
    await open(page, client);
    await field(page).fill('30');
    await field(page).press('Enter');
    await expect(main(page)).toContainText('You lose 10,55 €');
    await expect(main(page)).not.toContainText('You keep');
    await checkPage(page);
    await button(page, 'Back').click();
    await expect(row(page)).toContainText('30,00 €');
    await expect(row(page)).toContainText('You lose 10,55 €');
    await checkPage(page);
  });

  test('what can’t be a price is explained after she leaves, and not saved', async ({ her: { page, client } }) => {
    await open(page, client, 65);
    for (const wrong of ['0', 'abc', '-5']) {
      await field(page).fill(wrong);
      await expect(page.getByText('Enter a price above 0 €.')).toHaveCount(0);
      await field(page).press('Enter');
      await expect(page.getByText('Enter a price above 0 €.')).toBeVisible();
      await expect(field(page)).toHaveValue(wrong);
      await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(main(page)).toContainText('You keep 24,45 €');
      expect(await price(client)).toBe(65);
    }
    await checkPage(page);
    await button(page, 'Use this').click();
    await expect(page.getByText('Enter a price above 0 €.')).toHaveCount(0);
    await expect(field(page)).toHaveValue('64,89');
    await expect.poll(() => price(client)).toBeNull();
  });

  test('“Use this” and an empty field return to the suggested price', async ({ her: { page, client } }) => {
    await open(page, client, 65);
    await expect(main(page)).toContainText('Suggested: 64,89 €');
    await button(page, 'Use this').click();
    await expect(field(page)).toHaveValue('64,89');
    await expect(main(page)).toContainText('This is the suggested price.');
    await expect.poll(() => price(client)).toBeNull();

    await field(page).fill('70');
    await field(page).press('Enter');
    await expect.poll(() => price(client)).toBe(70);
    await field(page).fill('');
    await field(page).press('Enter');
    await expect(field(page)).toHaveValue('64,89');
    await expect.poll(() => price(client)).toBeNull();
  });

  test('a round price is one tap away, also while she types', async ({ her: { page, client } }) => {
    let saves = 0;
    page.on('request', (request) => { if (request.url().includes('save_cake')) saves += 1; });
    await open(page, client);
    await button(page, 'Round to 65 €').click();
    await expect(field(page)).toHaveValue('65,00');
    await expect(main(page)).toContainText('You keep 24,45 €');
    await expect.poll(() => price(client)).toBe(65);
    await expect(button(page, 'Round to 65 €')).toHaveCount(0);
    await expect(button(page, 'Use this')).toBeVisible();

    await field(page).fill('70');
    await field(page).press('Enter');
    await expect.poll(() => price(client)).toBe(70);
    saves = 0;
    await field(page).tap();
    await page.keyboard.type('9');
    await button(page, 'Round to 65 €').tap();
    await expect(field(page)).toHaveValue('65,00');
    await expect(field(page)).not.toBeFocused();
    await expect.poll(() => price(client)).toBe(65);
    expect(saves).toBe(1);
  });

  test('a save without an answer keeps the price on screen and claims nothing', async ({ her: { page, client } }) => {
    await open(page, client);
    let answer = () => {};
    const held = new Promise<void>((done) => { answer = done; });
    await page.route(SAVE, async (route) => { await held; await route.continue(); });
    await field(page).fill('65');
    await field(page).press('Enter');
    await expect(main(page)).toContainText('You keep 24,45 €');
    await page.waitForTimeout(1500);
    await expect(page.getByText('Price saved')).toHaveCount(0);
    await expect(field(page)).toHaveValue('65,00');
    await button(page, 'Back').click();
    await expect(row(page)).toContainText('65,00 €');
    answer();
    await expect(page.getByText('Price saved')).toBeVisible();
    expect(await price(client)).toBe(65);
  });

  test('two quick prices are not a conflict with herself', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.route(SAVE, async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue(); });
    await field(page).fill('65');
    await field(page).press('Enter');
    await field(page).fill('7');
    await expect(page.getByText('Price saved')).toBeVisible();
    await field(page).fill('70');
    await field(page).press('Enter');
    await expect.poll(() => price(client)).toBe(70);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(field(page)).toHaveValue('70,00');
  });

  test('a refused price goes back, with the reason', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.route(SAVE, (route) => route.fulfill({
      status: 400, contentType: 'application/json', body: JSON.stringify({ code: '23514', message: 'refused' }),
    }));
    await field(page).fill('65');
    await field(page).press('Enter');
    await expect(page.getByRole('alert')).toContainText('Couldn’t save. Nothing was changed.');
    await expect(field(page)).toHaveValue('64,89');
    await expect(main(page)).toContainText('You keep 24,33 €');
    await expect(page.getByText('Price saved')).toHaveCount(0);
  });

  test('a change on another device that arrives while she types is not overwritten', async ({ her: { page, client } }) => {
    await open(page, client);
    await field(page).fill('65');
    await elsewhere(client, 70);
    const read = page.waitForResponse('**/rest/v1/cakes*');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await read;
    await page.waitForTimeout(300);
    await expect(field(page)).toHaveValue('65');
    await field(page).press('Enter');
    await expect(page.getByRole('dialog', { name: 'This cake was changed on another device' })).toBeVisible();
    // Closing it without a choice keeps what is stored, and says how to get hers back.
    await page.keyboard.press('Escape');
    await expect(field(page)).toHaveValue('70,00');
    await button(page, 'Undo').click();
    await expect(field(page)).toHaveValue('65,00');
    await expect.poll(() => price(client)).toBe(65);
  });

  test('a cake deleted on another device can be brought back with her price', async ({ her: { page, client } }) => {
    await open(page, client);
    const { error } = await client.from('cakes').update({ deleted_at: new Date().toISOString() }).eq('name', CAKE);
    expect(error).toBeNull();
    await field(page).fill('65');
    await field(page).press('Enter');
    const sheet = page.getByRole('dialog', { name: 'This cake was deleted on another device' });
    await sheet.getByRole('button', { name: 'Bring it back' }).click();
    await expect(field(page)).toHaveValue('65,00');
    await expect.poll(async () => (await stored(client))?.myPrice).toBe(65);
  });

  test('offline the price can be read but not changed', async ({ her: { page, client }, context }) => {
    await open(page, client, 65);
    await context.setOffline(true);
    await expect(field(page)).toHaveAttribute('readonly');
    await expect(button(page, 'Use this')).toBeDisabled();
    await expect(field(page)).toHaveValue('65,00');
    await context.setOffline(false);
    await expect(field(page)).toBeEditable();
  });

  test('a price typed as the connection drops is kept, and saved when it returns', async ({ her: { page, client }, context }) => {
    await open(page, client);
    await field(page).fill('65');
    await context.setOffline(true);
    await expect(field(page)).toHaveAttribute('readonly');
    await field(page).blur();
    await expect(main(page)).toContainText('Not saved yet. Check your connection and try again.');
    await expect(field(page)).toHaveValue('65');
    await context.setOffline(false);
    await expect.poll(() => price(client)).toBe(65);
    await expect(main(page)).not.toContainText('Not saved yet.');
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
    await expect(main(page)).toContainText('You keep 24,45 €');
    await expect(main(page)).not.toContainText('Not saved yet.');
    expect(await price(client)).toBeNull();
    confirm();
    await expect(page.getByText('Price saved')).toBeVisible();
    expect(await price(client)).toBe(65);
  });

  test('with the keyboard open she sees the field and what she keeps', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.setViewportSize({ width: 360, height: 640 });
    await field(page).tap();
    // The keyboard takes its room from the page (interactive-widget=resizes-content).
    await page.setViewportSize({ width: 360, height: 360 });
    await page.keyboard.type('65');
    const keep = main(page).getByText('You keep');
    await expect.poll(async () => {
      const box = (await keep.boundingBox())!;
      return box.y + box.height <= 360;
    }).toBe(true);
    expect((await field(page).boundingBox())!.y).toBeGreaterThanOrEqual(54);
    await expect(page.getByRole('link', { name: 'Edit recipe' })).toBeHidden();
  });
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

    await find(page).fill('xyz');
    await expect(page.getByText('No cake matches “xyz”.')).toBeVisible();
    await checkPage(page);
    await button(page, 'Clear search').click();
    await expect(find(page)).toBeFocused();
    await expect(main(page).getByRole('link')).toHaveCount(9);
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
