// The form for one ingredient, on the test page in `harness/`.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveIngredient } from '../../src/data/changes';
import { loadWorkspace } from '../../src/data/workspace';
import type { Ingredient } from '../../src/domain/types';
import { arrived, expect, seed, test } from './session';

const HARNESS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 10}`;
const FLOUR = 'Flour T55 1 kg';

const sheet = (page: Page, name = 'Add ingredient') => page.getByRole('dialog', { name });
const field = (page: Page, name: string) => page.getByRole('dialog').getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const unit = (page: Page) => page.getByRole('dialog').getByRole('combobox', { name: 'Unit' });
const result = (page: Page) => page.locator('dialog [data-result]');

const stored = async (client: SupabaseClient, name: string) =>
  (await loadWorkspace(client)).ingredients.find((item) => item.name === name);

async function open(page: Page, client: SupabaseClient, which: string) {
  await seed(client, 'sample');
  await page.goto(`${HARNESS}/?ingredient`);
  await expect(page.getByText('Can save')).toBeVisible({ timeout: 15_000 });
  await button(page, which).press('Enter');
  await arrived(page);
}

/** A tap in the same place right after a panel has opened or closed is taken for a double tap. Nobody has read anything by then. */
const toRead = (page: Page) => page.waitForTimeout(400);

/** Another device changes flour, and this one hears of it. */
async function elsewhere(page: Page, client: SupabaseClient, change: Partial<Ingredient>) {
  await saveIngredient(client, { ...(await stored(client, FLOUR))!, ...change });
  const read = page.waitForResponse('**/rest/v1/ingredients*');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await read;
  await page.waitForTimeout(200);
}

/** Another device deletes flour, and this one hears of it. */
async function remove(page: Page, client: SupabaseClient) {
  const { error } = await client.from('ingredients').update({ deleted_at: new Date().toISOString() }).eq('name', FLOUR);
  if (error) throw error;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
}

/** Nothing sticks out of the panel, and axe finds nothing. */
async function checkPanel(page: Page) {
  await arrived(page);
  const widths = await page.locator('dialog [data-panel] > :last-child').first().evaluate((body) => [body.scrollWidth, body.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  // The panel itself never moves: only what is inside it scrolls.
  expect(await page.locator('dialog').first().evaluate((dialog) => dialog.scrollHeight - dialog.clientHeight)).toBe(0);
  const { violations } = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

test.describe('on every size', () => {
  test('the form fits, empty, with errors and filled', async ({ her: { page, client } }) => {
    await open(page, client, 'Several');
    await checkPanel(page);
    await button(page, 'Save').click();
    await expect(page.getByText('Enter a name.')).toBeVisible();
    await expect(page.getByText('Enter what you paid.')).toBeVisible();
    await expect(page.getByText('Enter the package amount.')).toBeVisible();
    await expect(field(page, 'Ingredient')).toBeFocused();
    await checkPanel(page);
    await field(page, 'Ingredient').fill('Extra long imported Madagascan vanilla bean paste with seeds 0,5 L');
    await field(page, 'What did you pay?').fill('1234,50');
    await expect(result(page)).toContainText('2469,00 €');
    await checkPanel(page);
    // The keyboard is open, on a small phone at twice the text size.
    await page.setViewportSize({ width: 195, height: 360 });
    await checkPanel(page);
    await field(page, 'What did you pay?').focus();
    await expect(field(page, 'What did you pay?')).toBeInViewport({ ratio: 1 });
  });
});

test.describe('the form', () => {
  test.beforeEach(({}, info) => test.skip(!['phone', 'iphone'].includes(info.project.name), 'the same on every size'));

  test('takes the package from the name, and saves', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await expect(field(page, 'Ingredient')).toBeFocused();
    await field(page, 'Ingredient').fill('Brown sugar 500 g');
    await expect(field(page, 'Package')).toHaveValue('');
    await page.keyboard.press('Enter');
    await expect(field(page, 'What did you pay?')).toBeFocused();
    await expect(field(page, 'Package')).toHaveValue('500');
    await expect(unit(page)).toHaveValue('g');
    await page.keyboard.type('1,49');
    await expect(result(page)).toHaveText('2,98 € per kg');
    await page.keyboard.press('Enter');
    await expect(field(page, 'Package')).toBeFocused();
    await field(page, 'Shop or brand').fill('Pingo Doce');
    await button(page, 'Save').click();
    await expect(sheet(page)).toHaveCount(0);
    // The other screen may put the focus where she goes on.
    await expect(page.getByLabel('Amount of Brown sugar 500 g')).toBeFocused();
    await expect.poll(async () => stored(client, 'Brown sugar 500 g')).toMatchObject({
      price: 1.49, amount: 500, unit: 'g', note: 'Pingo Doce', deletedAt: null,
      checkedOn: await page.evaluate(() => new Date().toLocaleDateString('sv')),
    });
  });

  test('never overwrites a package she typed', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Package').fill('2');
    await unit(page).selectOption('kg');
    await field(page, 'Ingredient').fill('Sugar 500 g');
    await field(page, 'What did you pay?').focus();
    await expect(field(page, 'Package')).toHaveValue('2');
    await expect(unit(page)).toHaveValue('kg');
  });

  test('a corrected name corrects the package it filled in', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill('Sugar 500 g');
    await field(page, 'What did you pay?').focus();
    await field(page, 'Ingredient').fill('Sugar 1 kg');
    await field(page, 'What did you pay?').focus();
    await expect(field(page, 'Package')).toHaveValue('1');
    await expect(unit(page)).toHaveValue('kg');
  });

  test('the unit is hers to choose, unless the name says it', async ({ her: { page, client } }) => {
    await open(page, client, 'Several');
    for (const [name, amount] of [['Leite', '1'], ['Farinha', '1000'], ['Ovos', '12']]) {
      await field(page, 'Ingredient').fill(name!);
      await field(page, 'Package').fill(amount!);
      await expect(unit(page)).toHaveValue('');
    }
    await unit(page).selectOption('piece');
    await field(page, 'What did you pay?').fill('2,39');
    await button(page, 'Save and add another').click();
    // Nothing of it is carried over to the next one.
    await expect(field(page, 'Ingredient')).toHaveValue('');
    await field(page, 'Package').fill('6');
    await expect(unit(page)).toHaveValue('');
  });

  test('one Enter confirms the package from the name', async ({ her: { page, client } }) => {
    await open(page, client, 'Several');
    await page.keyboard.type('Butter 250 g');
    await page.keyboard.press('Enter');
    await page.keyboard.type('2,49');
    await expect(field(page, 'What did you pay?')).toHaveAttribute('enterkeyhint', 'next');
    await page.keyboard.press('Enter');
    await expect(field(page, 'Package')).toBeFocused();
    // Selected, so that a correction is only typed.
    await page.keyboard.type('200');
    await expect(field(page, 'Package')).toHaveValue('200');
    await expect(unit(page)).toHaveValue('g');
    await page.keyboard.press('Enter');
    await expect(field(page, 'Shop or brand')).toBeFocused();
  });

  test('a package she hasn’t seen yet is shown before it is saved', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'What did you pay?').fill('2,49');
    await field(page, 'Ingredient').fill('Butter 250 g');
    // Straight from the name to the button.
    await button(page, 'Save').tap();
    await expect(field(page, 'Package')).toHaveValue('250');
    await expect(field(page, 'Package')).toBeFocused();
    expect(await stored(client, 'Butter 250 g')).toBeUndefined();
    await toRead(page);
    await button(page, 'Save').tap();
    await expect.poll(async () => stored(client, 'Butter 250 g')).toMatchObject({ amount: 250, unit: 'g' });
  });

  for (const way of ['the “next” key', 'the button']) {
    test(`asks for a unit that is missing, by ${way}`, async ({ her: { page, client } }) => {
      await open(page, client, 'Several');
      await field(page, 'Ingredient').fill('Fermento');
      await field(page, 'What did you pay?').fill('0,45');
      await field(page, 'Package').fill('5');
      await expect(unit(page)).toHaveValue('');
      await expect(result(page)).toHaveText('Choose a unit for the package.');
      // It leads to the list of units, and from there on to what is next.
      if (way === 'the button') await button(page, 'Save and add another').tap();
      else await page.keyboard.press('Enter');
      await expect(unit(page)).toBeFocused();
      await expect(result(page)).toHaveRole('alert');
      await expect(field(page, 'Ingredient')).toHaveValue('Fermento');
      expect(await stored(client, 'Fermento')).toBeUndefined();
      await unit(page).selectOption('g');
      await expect(field(page, 'Shop or brand')).toBeFocused();
      await expect(result(page)).toHaveText('90,00 € per kg');
      await button(page, 'Save and add another').tap();
      await expect.poll(async () => stored(client, 'Fermento')).toMatchObject({ amount: 5, unit: 'g' });
    });
  }

  for (const save of ['Save', 'Save and add another']) {
    test(`a package she has not been in is shown before “${save}”`, async ({ her: { page, client } }) => {
      await open(page, client, 'Several');
      await page.keyboard.type('Ramequim 100 ml');
      await page.keyboard.press('Enter');
      await page.keyboard.type('3,50');
      // Also not by a double tap: she can't have read it in between.
      const { x, y, width, height } = (await button(page, save).boundingBox())!;
      for (const pause of [120, 500]) {
        await page.touchscreen.tap(x + width / 2, y + height / 2);
        await page.waitForTimeout(pause);
      }
      await expect(field(page, 'Ingredient')).toHaveValue('Ramequim 100 ml');
      await expect(field(page, 'Package')).toBeFocused();
      expect(await stored(client, 'Ramequim 100 ml')).toBeUndefined();
      await page.keyboard.type('6');
      await unit(page).selectOption('piece');
      await button(page, save).tap();
      await expect.poll(async () => stored(client, 'Ramequim 100 ml')).toMatchObject({ amount: 6, unit: 'piece' });
    });
  }

  test('a package from a new name is shown first for one she has, too', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await client.from('ingredients').update({ amount: null, name: 'Flour' }).eq('name', FLOUR);
    await page.goto(`${HARNESS}/?ingredient`);
    await expect(page.getByText('Can save')).toBeVisible({ timeout: 15_000 });
    await button(page, 'Change flour').press('Enter');
    await field(page, 'Ingredient').fill('Flour 500 g');
    await field(page, 'Shop or brand').focus();
    await button(page, 'Save').tap();
    await expect(field(page, 'Package')).toBeFocused();
    await expect(field(page, 'Package')).toHaveValue('500');
    expect((await stored(client, 'Flour'))!.amount).toBeNull();
    await page.waitForTimeout(400);
    await button(page, 'Save').tap();
    await expect.poll(async () => stored(client, 'Flour 500 g')).toMatchObject({ amount: 500, unit: 'g' });
  });

  test('a closed form that comes back still shows the package from its name', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await page.keyboard.type('Butter 250 g');
    await page.keyboard.press('Enter');
    await page.goBack();
    await button(page, 'Go on').press('Enter');
    await expect(field(page, 'What did you pay?')).toBeFocused();
    await page.keyboard.type('2,49');
    await page.keyboard.press('Enter');
    await expect(field(page, 'Package')).toBeFocused();
    await expect(field(page, 'Package')).toHaveValue('250');
  });

  test('a hint under the empty name says how to save a step, and nothing moves when it goes', async ({ her: { page, client } }) => {
    const hint = page.getByText('End with the size, like “Farinha 1 kg”.');
    await open(page, client, 'New');
    for (const height of [844, 330]) {
      await page.setViewportSize({ width: 360, height });
      await field(page, 'Ingredient').fill('');
      await expect(hint).toBeInViewport({ ratio: 1 });
      await expect(field(page, 'Ingredient')).toHaveAccessibleDescription('End with the size, like “Farinha 1 kg”.');
      const below = async () => (await field(page, 'What did you pay?').boundingBox())!.y;
      const before = await below();
      await page.keyboard.type('F');
      await expect(hint).toBeHidden();
      await expect(field(page, 'Ingredient')).toHaveAccessibleDescription('');
      expect(Math.abs(await below() - before)).toBeLessThan(1);
    }
    await checkPanel(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    await button(page, 'Change flour').press('Enter');
    await field(page, 'Ingredient').fill('');
    await expect(hint).toBeHidden();
  });

  test('a price that can hardly be right is questioned, and saved all the same', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill('Farinha');
    await field(page, 'What did you pay?').fill('0,45');
    await field(page, 'Package').fill('5');
    await unit(page).selectOption('kg');
    await expect(result(page)).toHaveText('0,09 € per kg. Is that right?');
    await field(page, 'Ingredient').fill('Salt');
    await field(page, 'What did you pay?').fill('1,00');
    await expect(result(page)).toHaveText('0,20 € per kg');
    await field(page, 'What did you pay?').fill('0,45');
    await button(page, 'Save').click();
    await expect.poll(async () => stored(client, 'Salt')).toMatchObject({ price: 0.45, amount: 5, unit: 'kg' });
  });

  test('“1.000” is a thousand grams', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill('Farinha');
    await field(page, 'What did you pay?').fill('0,89');
    await field(page, 'Package').click();
    await page.keyboard.type('1.000');
    await expect(unit(page)).toHaveValue('');
    await unit(page).selectOption('g');
    await expect(field(page, 'Package')).toHaveValue('1000');
    await expect(result(page)).toHaveText('0,89 € per kg');
    await field(page, 'Package').fill('');
    await page.keyboard.type('2.500');
    await expect(field(page, 'Package')).toHaveValue('2500');
  });

  test('a package from the name goes when the name means something else', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill('Farinha 1 kg');
    await field(page, 'What did you pay?').focus();
    await expect(unit(page)).toHaveValue('kg');
    await field(page, 'Ingredient').fill('Farinha');
    await field(page, 'What did you pay?').focus();
    await expect(field(page, 'Package')).toHaveValue('1');
    await field(page, 'Ingredient').fill('Fermento');
    await field(page, 'What did you pay?').focus();
    await expect(field(page, 'Package')).toHaveValue('');
    await expect(unit(page)).toHaveValue('');
  });

  test('what isn’t certain is left to her', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'What did you pay?').fill('5,34');
    for (const name of ['Leite pack6 1L', 'Copos 200ml', 'Mel 1kg500', 'Fermipan 5saq 11g', 'Leite 1L cx6']) {
      await field(page, 'Ingredient').fill(name);
      await field(page, 'Shop or brand').focus();
      await expect(field(page, 'Package')).toHaveValue('');
    }
    await field(page, 'Ingredient').fill('Forminhas cupcake');
    await field(page, 'Package').fill('100');
    await unit(page).selectOption('piece');
    await field(page, 'What did you pay?').fill('1,00');
    await expect(result(page)).toHaveText('0,01 € per piece. Is that right?');
  });

  test('says when she has it already, and lets her go on', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill('FLÓUR t55 1 KG');
    await expect(page.getByText('You already have')).toHaveCount(0);
    await field(page, 'What did you pay?').focus();
    await expect(page.getByText(`You already have ${FLOUR}, 0,89 €/kg.`)).toBeVisible();
    await field(page, 'What did you pay?').fill('0,99');
    await page.keyboard.press('Enter');
    await button(page, 'Save').click();
    await expect.poll(async () => (await loadWorkspace(client)).ingredients.length).toBe(9);
    // Not about itself.
    await button(page, 'Change flour').click();
    await field(page, 'Ingredient').fill('White sugar 1 kg');
    await field(page, 'Shop or brand').focus();
    await expect(page.getByText('You already have White sugar 1 kg, 1,09 €/kg.')).toBeVisible();
  });

  test('one she has already can be changed instead, with what she has typed', async ({ her: { page, client } }) => {
    await open(page, client, 'Several');
    const dialog = page.getByRole('dialog');
    await field(page, 'Ingredient').fill('flour t55 1 kg');
    await field(page, 'What did you pay?').fill('0,99');
    await field(page, 'Package').fill('2');
    const change = button(page, 'Change it');
    // As high as a finger needs, though the line is low.
    expect(await change.evaluate((one) => {
      const { x, y, width, height } = one.getBoundingClientRect();
      return [-11, 11].every((down) => document.elementFromPoint(x + width / 2, y + height / 2 + down) === one);
    })).toBe(true);
    await change.tap();
    await expect(dialog.getByRole('heading')).toHaveText('Edit ingredient');
    await expect(field(page, 'Ingredient')).toHaveValue(FLOUR);
    await expect(field(page, 'What did you pay?')).toHaveValue('0,99');
    await expect(field(page, 'What did you pay?')).toBeFocused();
    await expect(field(page, 'Package')).toHaveValue('2');
    await expect(unit(page)).toHaveValue('kg');
    await expect(button(page, 'Save and add another')).toHaveCount(0);
    await toRead(page);
    await button(page, 'Save').tap();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => stored(client, FLOUR)).toMatchObject({ price: 0.99, amount: 2, unit: 'kg', note: 'Continente' });
    expect((await loadWorkspace(client)).ingredients.length).toBe(8);
    // Whoever opened the form hears of it, as of a new one.
    await expect(page.getByLabel(`Amount of ${FLOUR}`)).toHaveCount(1);
  });

  test('one she has already goes where the new one was wanted, also unchanged', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill(FLOUR);
    await field(page, 'What did you pay?').focus();
    await button(page, 'Change it').tap();
    await toRead(page);
    await button(page, 'Save').tap();
    await expect(page.getByLabel(`Amount of ${FLOUR}`)).toHaveCount(1);
    expect(await stored(client, FLOUR)).toMatchObject({ price: 0.89, amount: 1, unit: 'kg' });
  });

  test('the lines between the fields stand under their labels, and nothing moves when they change', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    const at = async (what: Locator) => (await what.boundingBox())!;
    const label = (text: string) => page.getByRole('dialog').locator('label').filter({ hasText: text });
    const hint = page.getByText('End with the size, like “Farinha 1 kg”.');
    const places = async () => [await at(label('What did you pay?')), await at(label('Shop or brand'))].map(({ y }) => Math.round(y));
    const before = await places();
    const left = (await at(label('Ingredient'))).x;
    expect((await at(hint)).x).toBeCloseTo(left, 0);
    // No more room than the line itself needs.
    expect(before[0]! - (await at(field(page, 'Ingredient'))).y - (await at(field(page, 'Ingredient'))).height).toBeLessThanOrEqual(36);
    expect(before[1]! - (await at(field(page, 'Package').locator('..'))).y - (await at(field(page, 'Package').locator('..'))).height).toBeLessThanOrEqual(36);
    await field(page, 'Ingredient').fill(FLOUR);
    await field(page, 'What did you pay?').fill('5');
    await expect(page.getByText('You already have')).toBeVisible();
    expect((await at(page.getByText('You already have'))).x).toBeCloseTo(left, 0);
    expect(await places()).toEqual(before);
    await expect(result(page)).toContainText('per kg');
    expect(await places()).toEqual(before);
    expect((await at(result(page))).x).toBeCloseTo(left, 0);
    await field(page, 'Ingredient').fill('Fermento');
    await field(page, 'Package').fill('5');
    await page.keyboard.press('Enter');
    await expect(result(page)).toHaveText('Choose a unit for the package.');
    expect(await places()).toEqual(before);
  });

  test('says that another device deleted it, and brings it back only with a change', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await remove(page, client);
    await expect(page.getByText('Deleted on another device. Save brings it back.')).toBeVisible();
    await button(page, 'Save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect((await stored(client, FLOUR))!.deletedAt).not.toBeNull();

    await client.from('ingredients').update({ deleted_at: null }).eq('name', FLOUR);
    const read = page.waitForResponse('**/rest/v1/ingredients*');
    await page.reload();
    await read;
    await page.waitForTimeout(300);
    await button(page, 'Change flour').press('Enter');
    await remove(page, client);
    await expect(page.getByText('Deleted on another device.')).toBeVisible();
    await field(page, 'What did you pay?').fill('0,99');
    await button(page, 'Save').click();
    await expect.poll(async () => stored(client, FLOUR)).toMatchObject({ price: 0.99, deletedAt: null });
  });

  test('a long name is shown whole, on two lines', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    const height = async () => (await field(page, 'Ingredient').boundingBox())!.height;
    const one = await height();
    await field(page, 'Ingredient').fill('Mel');
    expect(await height()).toBeCloseTo(one, 1);
    await field(page, 'Ingredient').fill('Cream cheese Philadelphia Original, light, 300 g');
    expect(await height()).toBeGreaterThan(one + 15);
    expect(await field(page, 'Ingredient').evaluate((input) => input.scrollHeight - input.clientHeight)).toBeLessThanOrEqual(0);
    // A name has no line breaks, also when she pastes one.
    await field(page, 'Ingredient').evaluate((input: HTMLTextAreaElement) => { input.setSelectionRange(0, 99); document.execCommand('insertText', false, 'Mel\nde flores'); });
    await expect(field(page, 'Ingredient')).toHaveValue('Mel de flores');
  });

  for (const height of [330, 404]) {
    test(`with the keyboard open on a small phone, name, price, package, unit and the price per kilo are in sight (${height})`, async ({ her: { page, client }, browserName }) => {
      // Safari's address needs some of an iPhone's screen.
      const seen = height + (browserName === 'webkit' ? 40 : 0);
      await page.setViewportSize({ width: 360, height: 640 });
      await open(page, client, 'Several');
      await field(page, 'Ingredient').fill('Fermento');
      await field(page, 'What did you pay?').fill('0,45');
      await page.setViewportSize({ width: 360, height: seen });
      // On with the keyboard's own key: a tap of this test would scroll by itself.
      await page.waitForTimeout(300);
      await page.keyboard.press('Enter');
      await expect(field(page, 'Package')).toBeFocused();
      await page.keyboard.type('5');
      await page.waitForTimeout(300);
      const hidden = await page.evaluate(() => {
        const panel = document.querySelector('dialog [data-panel]')!;
        const parts = [...panel.querySelectorAll('textarea, select, [data-result]'), ...[...panel.querySelectorAll('[inputmode=decimal]')].map((input) => input.closest('div')!)];
        if (parts.length !== 5) throw new Error(`${parts.length} parts`);
        return parts.filter((part) => {
          const { left, right, top, bottom } = part.getBoundingClientRect();
          return [top + 4, bottom - 4].some((y) => {
            const there = document.elementFromPoint(left + Math.min(24, (right - left) / 2), y);
            return !there || !(part.contains(there) || there.contains(part));
          });
        }).length;
      });
      expect(hidden).toBe(0);
      await expect(button(page, 'Save and add another')).toBeInViewport({ ratio: 1 });
      expect((await button(page, 'Save and add another').boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  }

  test('opens at the price when the name is known', async ({ her: { page, client } }) => {
    await open(page, client, 'New farinha');
    await expect(field(page, 'Ingredient')).toHaveValue('farinha 1 kg');
    await expect(field(page, 'Package')).toHaveValue('1');
    await expect(field(page, 'What did you pay?')).toBeFocused();
  });

  test('a price of 0 is allowed, a wrong one is not', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill('Garden lemons');
    await field(page, 'Package').fill('1');
    await unit(page).selectOption('kg');
    await field(page, 'What did you pay?').fill('free');
    // Not while she types.
    await expect(page.getByText('Enter what you paid.')).toHaveCount(0);
    await field(page, 'Shop or brand').focus();
    await expect(page.getByText('Enter what you paid.')).toBeVisible();
    await button(page, 'Save').click();
    await expect(field(page, 'What did you pay?')).toBeFocused();
    await page.keyboard.type('0');
    await expect(page.getByText('Enter what you paid.')).toHaveCount(0);
    await button(page, 'Save').click();
    await expect.poll(async () => (await stored(client, 'Garden lemons'))?.price).toBe(0);
  });

  test('takes several in a row, and keeps the shop', async ({ her: { page, client } }) => {
    await open(page, client, 'Several');
    await page.keyboard.type('Butter 250 g');
    await page.keyboard.press('Enter');
    await page.keyboard.type('2,49');
    await page.keyboard.press('Enter');
    // The package from the name, to be seen, and then the shop.
    await expect(field(page, 'Package')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(field(page, 'Shop or brand')).toBeFocused();
    await page.keyboard.type('Continente');
    await page.keyboard.press('Enter');

    await expect(field(page, 'Ingredient')).toBeFocused();
    await expect(field(page, 'Ingredient')).toHaveValue('');
    await expect(field(page, 'What did you pay?')).toHaveValue('');
    await expect(field(page, 'Package')).toHaveValue('');
    await expect(field(page, 'Shop or brand')).toHaveValue('Continente');
    await expect(page.getByText(/^Enter /)).toHaveCount(0);

    await page.keyboard.type('Milk');
    await page.keyboard.press('Enter');
    await page.keyboard.type('0,95');
    await page.keyboard.press('Enter');
    await expect(field(page, 'Package')).toBeFocused();
    await expect(field(page, 'Package')).toHaveAttribute('enterkeyhint', 'done');
    await page.keyboard.type('1');
    await unit(page).selectOption('L');
    await button(page, 'Save and add another').click();
    await expect(field(page, 'Ingredient')).toBeFocused();
    await expect.poll(async () => stored(client, 'Milk')).toMatchObject({ price: 0.95, amount: 1, unit: 'L', note: 'Continente' });
    expect(await stored(client, 'Butter 250 g')).toMatchObject({ price: 2.49, amount: 250, unit: 'g', note: 'Continente' });

    // Nothing typed: nothing to lose.
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(button(page, 'Go on')).toHaveCount(0);
  });

  test('gives back what she had typed when it closes', async ({ her: { page, client } }) => {
    await open(page, client, 'New');
    await field(page, 'Ingredient').fill('Cocoa');
    await field(page, 'What did you pay?').fill('3,99');
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    expect(await stored(client, 'Cocoa')).toBeUndefined();
    await button(page, 'Go on').click();
    await expect(field(page, 'Ingredient')).toHaveValue('Cocoa');
    await expect(field(page, 'What did you pay?')).toHaveValue('3,99');
  });

  test('changes a price in the digits and Enter', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await expect(sheet(page, 'Edit ingredient')).toBeVisible();
    await expect(field(page, 'What did you pay?')).toBeFocused();
    await expect(field(page, 'Last checked')).toHaveValue('2026-07-18');
    await page.keyboard.type('0,99');
    await expect(field(page, 'Last checked')).not.toHaveValue('2026-07-18');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => stored(client, FLOUR)).toMatchObject({ price: 0.99, amount: 1, unit: 'kg', note: 'Continente' });
  });

  test('an unchanged form saves nothing', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await button(page, 'Save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel(`Amount of ${FLOUR}`)).toHaveCount(0);

    // The focus goes back to the button, and the same Enter must not press it.
    await button(page, 'Change flour').click();
    await page.keyboard.press('Enter');
    await expect(button(page, 'Change flour')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('warns before a unit that her cakes can’t use', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await unit(page).selectOption('g');
    await field(page, 'Package').fill('1000');
    await unit(page).selectOption('piece');
    await button(page, 'Save').click();
    const warning = sheet(page, 'Change the unit?');
    await expect(warning).toContainText('1 cake uses this in g. Its amount will need checking.');
    await toRead(page);
    await button(page, 'Go back').click();
    await expect(warning).toHaveCount(0);
    await toRead(page);
    await button(page, 'Save').click();
    await toRead(page);
    await button(page, 'Change it').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await stored(client, FLOUR))?.unit).toBe('piece');
  });

  test('shows what another device changed, as long as she hasn’t typed there', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await elsewhere(page, client, { price: 1.29 });
    await expect(field(page, 'What did you pay?')).toHaveValue('1,29');
    await field(page, 'Shop or brand').fill('Lidl');
    await elsewhere(page, client, { price: 1.35 });
    await expect(field(page, 'What did you pay?')).toHaveValue('1,35');
    await button(page, 'Save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => stored(client, FLOUR)).toMatchObject({ price: 1.35, note: 'Lidl' });
  });

  /** Another device changes flour, and this phone hasn't heard of it. */
  const unheard = async (client: SupabaseClient, change: Partial<Ingredient>) =>
    saveIngredient(client, { ...(await stored(client, FLOUR))!, ...change });

  test('the app asks when both changed the same thing, heard of or not', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await field(page, 'What did you pay?').fill('0,99');
    await elsewhere(page, client, { price: 1.29 });
    await expect(field(page, 'What did you pay?')).toHaveValue('0,99');
    await button(page, 'Save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const notice = page.getByRole('alert');
    await expect(notice).toContainText(/is now 1,29\s€, changed on another device\. Yours was 0,99\s€\./);
    expect((await stored(client, FLOUR))!.price).toBe(1.29);
    await notice.getByRole('button', { name: 'Keep theirs' }).press('Enter');
    await expect(notice).toHaveCount(0);

    await button(page, 'Change flour').press('Enter');
    await expect(field(page, 'What did you pay?')).toHaveValue('1,29');
    await field(page, 'What did you pay?').fill('0,99');
    await unheard(client, { price: 1.39 });
    await button(page, 'Save').click();
    await expect(notice).toContainText(/is now 1,39\s€/);
    await notice.getByRole('button', { name: 'Use mine' }).press('Enter');
    await expect.poll(async () => (await stored(client, FLOUR))?.price).toBe(0.99);
  });

  test('a new price here and a new package there are never put together', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await field(page, 'What did you pay?').fill('0,99');
    await elsewhere(page, client, { amount: 500, unit: 'g' });
    await expect(field(page, 'Package')).toHaveValue('1');
    await button(page, 'Save').click();
    await expect(page.getByRole('alert')).toContainText('changed on another device');
    expect(await stored(client, FLOUR)).toMatchObject({ price: 0.89, amount: 500, unit: 'g' });
  });

  test('what another device changed about the rest stays, also when this phone hasn’t heard of it', async ({ her: { page, client } }) => {
    await open(page, client, 'Change flour');
    await field(page, 'What did you pay?').fill('0,99');
    await unheard(client, { note: 'Lidl', name: 'Farinha T55' });
    await button(page, 'Save').click();
    await expect.poll(async () => stored(client, 'Farinha T55')).toMatchObject({ price: 0.99, note: 'Lidl', amount: 1, unit: 'kg' });
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
