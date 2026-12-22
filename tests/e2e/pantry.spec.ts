// The pantry: what she bought, and what it does to her cakes.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { eur } from '../../src/domain/format';
import { shownKeep } from '../../src/domain/price';
import type { Ingredient } from '../../src/domain/types';
import { kept } from './device';
import { expect, seed, test } from './session';

const CAKE = 'Basque cheesecake';
const CHEESE = 'Cream cheese Philadelphia 300 g';
const BUTTER = 'Unsalted butter 250 g';

const main = (page: Page) => page.getByRole('main');
const rows = (page: Page) => main(page).getByRole('listitem');
const row = (page: Page, name: string) => rows(page).filter({ hasText: name }).getByRole('button');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
const form = (page: Page) => page.getByRole('dialog', { name: /^(Add|Edit) ingredient$/ });
const field = (page: Page, name: string) => form(page).getByLabel(name, { exact: true });
const find = (page: Page) => page.getByRole('searchbox', { name: 'Find an ingredient' });
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

const stored = async (client: SupabaseClient, name: string) =>
  (await loadWorkspace(client)).ingredients.find((item) => item.name === name);

async function add(client: SupabaseClient, items: { name: string; price?: number; amount?: number | null; unit?: string; note?: string }[]) {
  const { error } = await client.from('ingredients').insert(items.map((item) => ({ price: 1, amount: 1, unit: 'kg', note: '', ...item })));
  if (error) throw error;
}

async function open(page: Page, client: SupabaseClient, what: 'sample' | 'nothing' = 'sample') {
  if (what === 'sample') await seed(client, 'sample');
  await page.goto('/pantry');
  await expect(page.getByRole('heading', { level: 1, name: 'Pantry' })).toBeVisible();
  if (what === 'sample') await expect(row(page, CHEESE)).toBeVisible();
}

/** What a cake costs with other ingredients than those stored. */
async function costWith(client: SupabaseClient, change: Partial<Ingredient>, name = CHEESE) {
  const { cakes, ingredients, settings } = await loadWorkspace(client);
  const items = ingredients.map((item) => (item.name === name ? { ...item, ...change } : item));
  return costCake(cakes.find((cake) => cake.name === CAKE)!, (id) => items.find((item) => item.id === id), settings);
}

/** Nothing sticks out sideways, and axe finds nothing. */
async function checkPage(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

test.describe('on every size', () => {
  test('shows what she paid, where, and the price per kilo', async ({ her: { page, client } }) => {
    await open(page, client);
    await expect(row(page, CHEESE)).toHaveText(new RegExp(`${CHEESE.replaceAll(' ', '\\s')}\\s*3,19\\s€ for 300 g\\s*Pingo Doce\\s*10,63\\s€/kg`));
    await expect(row(page, 'Eggs')).toContainText(/for 12 pc\s*Mercado do Bolhão\s*0,20\s€\/pc/);
    await expect(row(page, CHEESE).locator('svg')).toBeVisible();
    await expect(rows(page)).toHaveCount(8);
    await expect(find(page)).toHaveCount(0);
    await checkPage(page);
  });

  test('an empty pantry offers the first step', async ({ her: { page, client } }) => {
    await open(page, client, 'nothing');
    await expect(main(page)).toContainText('Nothing in your pantry yet');
    await expect(main(page).locator('svg').first()).toBeVisible();
    await expect(button(page, 'Add ingredient')).toHaveCount(1);
    await checkPage(page);
    await button(page, 'Add ingredient').click();
    await expect(field(page, 'Name')).toBeFocused();
  });

  test('forty with long names stay in line, those without a package first', async ({ her: { page, client } }) => {
    await add(client, Array.from({ length: 40 }, (_, i) => ({
      name: `${['Supercalifragilisticexpialidocious-Backpulver', 'Creme de pistácio siciliano com pedaços 200 g', 'Sal', 'Açúcar'][i % 4]} ${i + 10}`,
      price: [128.5, 12.9, 0.4, 1.09][i % 4], amount: i === 21 ? null : [20, 200, 1, 1][i % 4],
      unit: i % 4 < 2 ? 'g' : 'kg', note: ['Casa Oriental, Rua de Santa Catarina', 'Continente', '', 'Sidul'][i % 4],
    })));
    await open(page, client, 'nothing');
    await expect(rows(page)).toHaveCount(40);
    await expect(rows(page).first()).toContainText('Needs a package amount');
    const names = await rows(page).locator('[data-name]').allTextContents();
    const others = names.slice(1);
    expect(others).toEqual([...others].sort((a, b) => a.localeCompare(b, 'pt')));
    const wrong = await rows(page).evaluateAll((items) => items.filter((item) => {
      const card = item.firstElementChild!;
      const [name, price] = ['[data-name]', '[data-unit-price]'].map((what) => item.querySelector(what)?.getBoundingClientRect());
      const box = card.getBoundingClientRect();
      return card.scrollWidth > card.clientWidth || box.right > window.innerWidth || (price && price.right > box.right - 8)
        || name!.right > box.right;
    }).length);
    expect(wrong).toBe(0);
    await checkPage(page);
  });
});

/** A tap in the same place right after a panel has opened or closed is taken for a double tap. Nobody has read anything by then. */
const toRead = (page: Page) => page.waitForTimeout(400);

/** Two taps with the same finger, faster than anything can be read. */
async function tapTwice(page: Page, x: number, y: number, pause = 120) {
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(pause);
  await page.touchscreen.tap(x, y);
}
async function middle(target: ReturnType<Page['locator']>): Promise<[number, number]> {
  const { x, y, width, height } = (await target.boundingBox())!;
  return [x + width / 2, y + height / 2];
}

test.describe('the pantry', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  test('five in a row, without closing the form', async ({ her: { page, client } }) => {
    await open(page, client, 'nothing');
    await button(page, 'Add ingredient').tap();
    for (const [name, price] of [['Flour T55 1 kg', '0,89'], ['Butter 250 g', '2,49'], ['Eggs 12 un', '2,39'], ['Sugar 1 kg', '1,09'], ['Cream 500 ml', '2,19']]) {
      await expect(field(page, 'Name')).toBeFocused();
      await page.keyboard.type(name!);
      await page.keyboard.press('Enter');
      await page.keyboard.type(price!);
      await button(page, 'Save and add another').tap();
      await expect(page.getByText(`${name} saved`)).toBeVisible();
      // A form that was only just emptied has no mistakes.
      await expect(form(page).getByText(/^Enter /)).toHaveCount(0);
    }
    await expect(field(page, 'Name')).toHaveValue('');
    await page.goBack();
    await expect(rows(page)).toHaveCount(5);
    await expect(rows(page).locator('[data-name]')).toHaveText(['Butter 250 g', 'Cream 500 ml', 'Eggs 12 un', 'Flour T55 1 kg', 'Sugar 1 kg']);
    await expect.poll(async () => (await loadWorkspace(client)).ingredients.length).toBe(5);
  });

  test('finds with or without accents, from nine on', async ({ her: { page, client } }) => {
    await open(page, client);
    await add(client, [{ name: 'Açúcar mascavado' }]);
    await page.reload();
    await find(page).fill('acucar');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText('Açúcar mascavado');
    await expect(rows(page).locator('mark')).toHaveText('Açúcar');
    // It is still there after she has looked at one.
    await row(page, 'mascavado').tap();
    await page.goBack();
    await expect(find(page)).toHaveValue('acucar');

    await find(page).fill('Baunilha');
    await expect(main(page)).toContainText('No ingredient matches “Baunilha”.');
    await button(page, 'Add “Baunilha”').tap();
    await expect(field(page, 'Name')).toHaveValue('Baunilha');
    await page.goBack();
    await button(page, 'Show all').tap();
    await expect(rows(page)).toHaveCount(9);
  });

  test('a new price shows what each cake costs now', async ({ her: { page, client } }) => {
    await open(page, client);
    const [before, after] = [await costWith(client, {}), await costWith(client, { price: 3.99 })];
    await row(page, CHEESE).tap();
    await page.keyboard.type('3,99');
    await button(page, 'Save').tap();
    const changes = sheet(page, `${CHEESE} saved`);
    await expect(changes.getByRole('heading', { name: 'New price' })).toBeVisible();
    await expect(changes.getByRole('link')).toHaveCount(1);
    const text = plain(await changes.getByRole('link').innerText()).replace(/\s+/g, ' ');
    expect(text).toContain(CAKE);
    expect(text).toContain(plain(`${eur(before.price)} → ${eur(after.price)}`));
    await expect(changes).not.toContainText('You keep');
    await checkPage(page);
    await button(page, 'Done').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, CHEESE)).toContainText('13,30 €/kg');
    await expect.poll(async () => (await stored(client, CHEESE))?.price).toBe(3.99);

    await row(page, CHEESE).tap();
    await page.keyboard.type('4,50');
    await page.keyboard.press('Enter');
    await button(page, 'Undo').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, CHEESE)).toContainText('3,99 €');
    await expect.poll(async () => (await stored(client, CHEESE))?.price).toBe(3.99);
  });

  test('a cake with her own price is listed by what she keeps', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const { error } = await client.from('cakes').update({ my_price: 65 }).eq('name', CAKE);
    if (error) throw error;
    const [before, after] = [await costWith(client, {}), await costWith(client, { price: 3.99 })];
    await page.goto('/pantry');
    await row(page, CHEESE).tap();
    await page.keyboard.type('3,99');
    await page.keyboard.press('Enter');
    const changes = sheet(page, `${CHEESE} saved`);
    await expect(changes.getByRole('heading', { name: 'New price' })).toHaveCount(0);
    await expect(changes.getByRole('heading', { name: 'You keep' })).toBeVisible();
    const text = plain(await changes.getByRole('link').innerText()).replace(/\s+/g, ' ');
    expect(text).toContain(plain(`${eur(shownKeep(65, before.total))} → ${eur(shownKeep(65, after.total))}`));
    await changes.getByRole('link').tap();
    await expect(page.getByRole('heading', { level: 1, name: CAKE })).toBeVisible();
    await page.goBack();
    await expect(row(page, CHEESE)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('without a cake that uses it there is only a message, with Undo', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page, BUTTER).tap();
    await page.keyboard.type('2,99');
    await page.keyboard.press('Enter');
    await expect(page.getByText(`${BUTTER} saved`)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, BUTTER)).toContainText('2,99 €');
    await button(page, 'Undo').tap();
    await expect(row(page, BUTTER)).toContainText('2,49 €');
    await expect.poll(async () => (await stored(client, BUTTER))?.price).toBe(2.49);
  });

  for (const heard of [true, false]) {
    test(`Undo never overwrites what another device changed since, ${heard ? 'heard of' : 'or this phone hasn’t heard of'}`, async ({ her: { page, client } }) => {
      await open(page, client);
      await row(page, BUTTER).tap();
      await page.keyboard.type('2,99');
      await page.keyboard.press('Enter');
      await expect(page.getByText(`${BUTTER} saved`)).toBeVisible();
      expect((await stored(client, BUTTER))!.price).toBe(2.99);
      const { error } = await client.from('ingredients').update({ price: 3.5 }).eq('name', BUTTER);
      if (error) throw error;
      if (heard) {
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
        await expect(row(page, BUTTER)).toContainText('3,50 €');
      }
      await button(page, 'Undo').tap();
      await expect(page.getByRole('alert')).toContainText(/is now 3,50\s€, changed on another device/);
      expect((await stored(client, BUTTER))!.price).toBe(3.5);
      await expect(row(page, BUTTER)).toContainText('3,50 €');
    });
  }

  test('nothing says “saved” when the app has to ask', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const name of [BUTTER, CHEESE]) {
      await row(page, name).tap();
      await page.keyboard.type('5,99');
      await client.from('ingredients').update({ price: 3.5 }).eq('name', name);
      await page.keyboard.press('Enter');
      const notice = page.getByRole('alert');
      await expect(notice).toContainText(/is now 3,50\s€, changed on another device/);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByText(`${name} saved`)).toHaveCount(0);
      await toRead(page);
      await notice.getByRole('button', { name: 'Keep theirs' }).tap();
      await expect(notice).toHaveCount(0);
    }
  });

  test('a unit that a cake can’t use is warned about, and the cake is named', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page, CHEESE).tap();
    await page.getByRole('radio', { name: 'pieces' }).check();
    await button(page, 'Save').tap();
    await expect(sheet(page, 'Change the unit?')).toContainText('1 cake uses this in g. Its amount will need checking.');
    await toRead(page);
    await button(page, 'Change it').tap();
    const changes = sheet(page, `${CHEESE} saved`);
    await expect(changes.getByRole('heading', { name: 'Needs checking' })).toBeVisible();
    await expect(changes.getByRole('link')).toContainText(CAKE);
    await checkPage(page);
  });

  test('deletes at once what no cake uses, with Undo', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page, BUTTER).tap();
    await button(page, 'Delete').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, BUTTER)).toHaveCount(0);
    await expect(page.getByText(`${BUTTER} deleted`)).toBeVisible();
    await expect.poll(async () => (await stored(client, BUTTER))?.deletedAt).not.toBeNull();
    await button(page, 'Undo').tap();
    await expect(row(page, BUTTER)).toBeVisible();
    await expect.poll(async () => (await stored(client, BUTTER))?.deletedAt).toBeNull();
  });

  test('asks before deleting what a cake uses, and the cake keeps its price', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page, CHEESE).tap();
    await button(page, 'Delete').tap();
    const question = sheet(page, `Delete ${CHEESE}?`);
    await expect(question).toContainText(`Used in ${CAKE}. It keeps its last price there.`);
    await checkPage(page);
    await toRead(page);
    await button(page, 'Keep').tap();
    await expect(question).toHaveCount(0);
    await expect(form(page)).toBeVisible();
    await button(page, 'Delete').tap();
    await toRead(page);
    await question.getByRole('button', { name: 'Delete' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, CHEESE)).toHaveCount(0);
    await page.getByRole('link', { name: 'Cakes' }).tap();
    await expect(main(page).getByRole('link').filter({ hasText: CAKE })).toContainText('64,89 €');
  });

  test('two with the same name are told apart by their shop', async ({ her: { page, client } }) => {
    await add(client, [{ name: 'Flour', note: 'Continente' }]);
    await open(page, client, 'nothing');
    await button(page, 'Add ingredient').tap();
    await field(page, 'Name').fill('Flour');
    await field(page, 'What did you pay?').fill('0,79');
    await field(page, 'Package amount').fill('1');
    await field(page, 'Shop or brand').fill('Lidl');
    await button(page, 'Save').tap();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: 'Continente' })).toHaveCount(1);
    await expect(rows(page).filter({ hasText: 'Lidl' })).toHaveCount(1);
  });

  test('what she typed comes back with Undo', async ({ her: { page, client } }) => {
    await open(page, client, 'nothing');
    await button(page, 'Add ingredient').tap();
    await field(page, 'Name').fill('Cocoa 200 g');
    await field(page, 'What did you pay?').fill('3,99');
    await page.goBack();
    await expect(page.getByText('Cocoa 200 g wasn’t saved')).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(field(page, 'What did you pay?')).toHaveValue('3,99');
    await expect(field(page, 'Package amount')).toHaveValue('200');
    await button(page, 'Save').tap();
    await expect(row(page, 'Cocoa')).toBeVisible();
  });

  test('without a connection she can look, and finish what she began', async ({ her: { page, client }, context }) => {
    await open(page, client);
    await kept(page, CAKE);
    await row(page, BUTTER).tap();
    await context.setOffline(true);
    await page.keyboard.type('2,79');
    await button(page, 'Save').tap();
    await expect(row(page, BUTTER)).toContainText('2,79 €');
    await expect(button(page, 'Add ingredient')).toBeDisabled();
    await row(page, CHEESE).tap();
    await expect(form(page)).toContainText('You’re offline. You can look, and change it later.');
    await expect(field(page, 'What did you pay?')).toHaveJSProperty('readOnly', true);
    await expect(button(page, 'Delete')).toHaveCount(0);
    await page.goBack();
    await context.setOffline(false);
    await expect(button(page, 'Add ingredient')).toBeEnabled();
    await expect.poll(async () => (await stored(client, BUTTER))?.price).toBe(2.79);
  });

  test('a double tap does only what the first tap says', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const pause of [60, 150, 250]) {
      // The card opens, and the second tap doesn't fall into the form or close it.
      await tapTwice(page, ...await middle(row(page, CHEESE)), pause);
      await page.waitForTimeout(500);
      await expect(form(page)).toBeVisible();
      await expect(field(page, 'What did you pay?')).toBeFocused();
      // Closed, and nothing opens behind it.
      await tapTwice(page, ...await middle(button(page, 'Save')), pause);
      await page.waitForTimeout(500);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page).toHaveURL('/pantry');
      // A tap outside closes it, and doesn't press what lies there.
      await row(page, CHEESE).tap();
      await expect(form(page)).toBeVisible();
      await page.waitForTimeout(500);
      await tapTwice(page, 60, 40, pause);
      await page.waitForTimeout(500);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page).toHaveURL('/pantry');
    }
  });

  test('a double tap on “Save and add another” saves one, and complains about nothing', async ({ her: { page, client } }) => {
    await open(page, client, 'nothing');
    await button(page, 'Add ingredient').tap();
    await field(page, 'Name').fill('Mel 500 g');
    await field(page, 'What did you pay?').fill('4');
    await tapTwice(page, ...await middle(button(page, 'Save and add another')));
    await expect(field(page, 'Name')).toHaveValue('');
    await page.waitForTimeout(300);
    await expect(form(page).getByText(/^Enter /)).toHaveCount(0);
    await expect(field(page, 'Name')).toBeFocused();
    // With nothing typed since, "Save" only means that she is done.
    await button(page, 'Save').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await loadWorkspace(client)).ingredients.length).toBe(1);
  });

  test('quick taps in different places all count', async ({ her: { page, client } }) => {
    await open(page, client);
    const add = await middle(button(page, 'Add ingredient'));
    await row(page, BUTTER).tap();
    await page.waitForTimeout(500);
    const saveAt = await middle(button(page, 'Save'));
    // As fast as the browser takes them: every one of them does what it says.
    await page.touchscreen.tap(...saveAt);
    await page.touchscreen.tap(...add);
    await expect(page.getByRole('dialog', { name: 'Add ingredient' })).toBeVisible();
    await page.keyboard.type('Mel');
    await expect(field(page, 'Name')).toHaveValue('Mel');
  });

  test('an open form survives a reload and a closed tab', async ({ her: { page, client } }) => {
    await open(page, client);
    await button(page, 'Add ingredient').tap();
    await field(page, 'Name').fill('Cocoa 200 g');
    await field(page, 'What did you pay?').fill('3,99');
    await page.reload();
    await expect(page.getByText('You were adding Cocoa 200 g.')).toBeVisible();
    await expect(field(page, 'Name')).toHaveValue('Cocoa 200 g');
    await expect(field(page, 'What did you pay?')).toHaveValue('3,99');
    await expect(field(page, 'Package amount')).toHaveValue('200');

    const next = await page.context().newPage();
    await page.close();
    await next.goto('/pantry');
    await expect(field(next, 'What did you pay?')).toHaveValue('3,99');
    await button(next, 'Save and add another').tap();
    await expect(field(next, 'Name')).toHaveValue('');
    // Saved: nothing is left of it.
    await next.reload();
    await expect(row(next, 'Cocoa')).toBeVisible();
    await next.waitForTimeout(500);
    await expect(next.getByRole('dialog')).toHaveCount(0);
    expect((await loadWorkspace(client)).ingredients.filter(({ name }) => name === 'Cocoa 200 g')).toHaveLength(1);

    // The same for a change. Closing the form gives it up.
    await row(next, BUTTER).tap();
    await next.keyboard.type('2,99');
    await next.reload();
    await expect(next.getByText(`You were changing ${BUTTER}.`)).toBeVisible();
    await expect(field(next, 'What did you pay?')).toHaveValue('2,99');
    await next.goBack();
    await expect(next.getByRole('dialog')).toHaveCount(0);
    await next.reload();
    await expect(row(next, BUTTER)).toContainText('2,49 €');
    await next.waitForTimeout(500);
    await expect(next.getByRole('dialog')).toHaveCount(0);
  });

  test('a change on another device while the app was closed is still asked about', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page, BUTTER).tap();
    await page.keyboard.type('2,99');
    await client.from('ingredients').update({ price: 3.5 }).eq('name', BUTTER);
    await page.reload();
    await expect(field(page, 'What did you pay?')).toHaveValue('2,99');
    await expect(rows(page).filter({ hasText: BUTTER })).toContainText('3,50 €');
    await button(page, 'Save').tap();
    await expect(page.getByRole('alert')).toContainText(/is now 3,50\s€, changed on another device/);
    expect((await stored(client, BUTTER))!.price).toBe(3.5);
  });

  test('signing out names an unfinished ingredient, and forgets it', async ({ her: { page, client } }) => {
    await open(page, client);
    await button(page, 'Add ingredient').tap();
    await field(page, 'Name').fill('Cocoa');
    await page.goto('/settings');
    await button(page, 'Sign out').tap();
    const question = sheet(page, 'Unsaved changes');
    await expect(question).toContainText('You have unsaved changes to Cocoa.');
    await question.getByRole('button', { name: 'Sign out' }).tap();
    await expect(button(page, 'Sign in with Google')).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('Cocoa');
  });

  test('Undo of a closed change changes the same ingredient', async ({ her: { page, client } }) => {
    await open(page, client);
    const { id } = (await stored(client, BUTTER))!;
    await row(page, BUTTER).tap();
    await field(page, 'Name').fill('Butter');
    await page.goBack();
    await expect(page.getByText(`Your change to ${BUTTER} wasn’t saved`)).toBeVisible();
    await button(page, 'Undo').tap();
    await expect(sheet(page, 'Edit ingredient')).toBeVisible();
    await button(page, 'Save').tap();
    await expect(rows(page)).toHaveCount(8);
    await expect.poll(async () => (await stored(client, 'Butter'))?.id).toBe(id);
  });

  test('a cake that now loses money says so', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await client.from('cakes').update({ my_price: 41 }).eq('name', CAKE);
    const [before, after] = [await costWith(client, {}), await costWith(client, { price: 3.99 })];
    await page.goto('/pantry');
    await row(page, CHEESE).tap();
    await page.keyboard.type('3,99');
    await page.keyboard.press('Enter');
    const [was, is] = [shownKeep(41, before.total), shownKeep(41, after.total)];
    expect(is).toBeLessThan(0);
    await expect(sheet(page, `${CHEESE} saved`).getByRole('link')).toContainText(plain(`${eur(was)} → you lose ${eur(-is)}`));
  });

  test('at twice the text size nothing is cut, scrolled or not', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.setViewportSize({ width: 195, height: 422 });
    await page.goto('/pantry');
    await expect(row(page, CHEESE)).toBeVisible();
    const tooWide = () => page.evaluate(() => [...document.querySelectorAll('body *')].filter((element) => {
      const { right, width } = element.getBoundingClientRect();
      return width > 1 && right > window.innerWidth + 0.5 && getComputedStyle(element).visibility !== 'hidden';
    }).map((element) => element.outerHTML.slice(0, 80)));
    expect(await tooWide()).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 500));
    await expect(page.locator('[data-collapsed]')).toBeVisible();
    await page.waitForTimeout(300);
    expect(await tooWide()).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(195);
    const add = page.locator('[data-bar]').getByRole('button', { name: 'Add ingredient' });
    await expect(add).toBeInViewport({ ratio: 1 });
    await add.tap();
    await expect(form(page)).toBeVisible();
    await page.waitForTimeout(400);
    expect(await tooWide()).toEqual([]);
  });
});
