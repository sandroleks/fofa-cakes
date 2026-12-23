// Entering and editing a recipe.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake } from '../../src/domain/types';
import { inDatabase, killable } from './browser';
import { cutOff, expireSession, onDevice, reconnect, sessionFor } from './device';
import { expect, seed, test, stepGone } from './session';

const CAKE = 'Basque cheesecake';
const SAVE = '**/rest/v1/rpc/save_cake';

const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const nameField = (page: Page) => page.getByRole('textbox', { name: 'Cake', exact: true });
const search = (page: Page) => page.getByRole('combobox', { name: 'Add an ingredient' });
const options = (page: Page) => page.getByRole('option');
const rows = (page: Page) => page.getByRole('list', { name: 'Recipe' }).getByRole('listitem');
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const amountOf = (page: Page, name: string) => page.getByRole('textbox', { name: `Amount of ${name}` });
/** The closed row's amount. */
const amountButton = (page: Page, name: string) => row(page, name).getByRole('button', { name: /change amount/ });
const unit = (page: Page, name: string) => page.getByRole('group', { name: 'Unit' }).getByRole('button', { name, exact: true });
const totals = (page: Page) => page.getByRole('region', { name: 'So far' });
const save = (page: Page) => button(page, 'Save');
const cancel = (page: Page) => button(page, 'Cancel');
/** The app's own notice, in the top bar. */
const line = (page: Page) => page.locator('[data-bar] [data-line]');
const undo = (page: Page) => button(page, 'Undo');
const offer = (page: Page, name: string) => page.getByRole('heading', { name: `You have unsaved changes to ${name}` });

const FLOUR = 'Flour T55 1 kg';
const CHEESE = 'Cream cheese Philadelphia 300 g';
const SUGAR = 'White sugar 1 kg';

const stored = async (client: SupabaseClient, name = CAKE) =>
  (await loadWorkspace(client)).cakes.find((cake) => cake.name === name)!;
const count = async (client: SupabaseClient) => (await loadWorkspace(client)).cakes.length;

async function openNew(page: Page, client?: SupabaseClient) {
  if (client) await seed(client, 'sample');
  await page.goto('/cakes/new');
  await expect(nameField(page)).toBeFocused();
}

/** From the list to the cake to its recipe, as she does it. */
async function openEdit(page: Page, client: SupabaseClient) {
  await seed(client, 'sample');
  await page.goto('/');
  await page.getByRole('main').getByRole('link').filter({ hasText: CAKE }).click();
  await page.getByRole('link', { name: 'Edit recipe' }).click();
  await expect(nameField(page)).toHaveValue(CAKE);
  await expect(save(page)).toBeEnabled();
}

/** Picks the best match and gives its amount, with nothing but the keyboard. */
async function add(page: Page, text: string, amount: string) {
  await expect(search(page)).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: /^Amount of/ })).toBeFocused();
  await page.keyboard.type(amount);
  await page.keyboard.press('Enter');
}

/** Nothing sticks out sideways, and axe finds nothing. */
async function checkPage(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

/** What she typed is safe on this phone. */
const keptOnPhone = (page: Page, text: string) => expect.poll(() => onDevice(page)).toContain(text);
const draftsOnPhone = (page: Page) => page.evaluate(() => new Promise<{ cake: Cake; source: string }[]>((resolve, reject) => {
  const open = indexedDB.open('fofa-drafts');
  open.onupgradeneeded = () => open.result.createObjectStore('drafts');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const all = open.result.transaction('drafts').objectStore('drafts').getAll();
    // What was dropped leaves a mark, without anything of hers in it.
    all.onsuccess = () => { open.result.close(); resolve(all.result.filter((row: { gone?: true }) => !row.gone)); };
  };
}));

/** Another phone saves this cake. */
async function elsewhere(client: SupabaseClient, fields: Partial<Cake>) {
  await saveCake(client, { ...await stored(client), ...fields });
}

async function deleteElsewhere(client: SupabaseClient, table: 'cakes' | 'ingredients', name: string) {
  const { error } = await client.from(table).update({ deleted_at: new Date().toISOString() }).eq('name', name);
  if (error) throw error;
}

/** The request arrives, but its answer is lost. */
const loseReply = async (route: Route) => {
  await route.fetch();
  await route.abort();
};

test.describe('on every size', () => {
  test('a new cake with five ingredients, by keyboard alone', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await checkPage(page);
    await page.keyboard.type('Lemon cheesecake');
    // The name says what it is, until she chooses.
    await expect(button(page, 'Cheesecake')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Tin size')).toBeFocused();
    await page.keyboard.type('22');
    await page.keyboard.press('Enter');
    // Most of the cost, so she is asked.
    await expect(page.getByLabel('Your hours')).toBeFocused();
    await page.keyboard.type('3,5');
    await page.keyboard.press('Enter');
    await add(page, 'cream ch', '600');
    await add(page, 'sug', '150');
    await add(page, 'egg', '3');
    await add(page, 'whip', '250');
    await add(page, 'flour', '20,5');
    await expect(search(page)).toBeFocused();
    await expect(search(page)).toHaveValue('');
    await expect(rows(page)).toHaveCount(5);
    await expect(totals(page)).toContainText('8,25 €');
    await checkPage(page);

    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(page).toHaveURL(/\/cakes\/[\w-]{36}$/);
    await expect(h1(page, 'Lemon cheesecake')).toBeVisible();
    await expect(page.getByText('Lemon cheesecake saved')).toBeVisible();

    const { ingredients } = await loadWorkspace(client);
    const cake = await stored(client, 'Lemon cheesecake');
    expect(cake).toMatchObject({ type: 'cheesecake', tinCm: 22, version: 1, box: 1.5, markup: 60, labourHours: 3.5 });
    expect(cake.lines.map(({ ingredientId, amount, unit }) => [ingredients.find(({ id }) => id === ingredientId)!.name, amount, unit])).toEqual([
      // Flour and sugar are bought by the kilo and weighed in grams.
      [CHEESE, 600, 'g'], [SUGAR, 150, 'g'], ['Eggs M · dozen', 3, 'piece'], ['Whipping cream 33% 500 ml', 250, 'ml'], [FLOUR, 20.5, 'g'],
    ]);
    // Nothing is left to ask about.
    expect(await draftsOnPhone(page)).toEqual([]);
    // Back goes to the list, not into the finished form.
    await page.goBack();
    await expect(page).not.toHaveURL(/new|edit/);
  });

  test('an empty cake says what is missing, and stores nothing', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await expect(page.getByText('Enter a cake name.')).toHaveCount(0);
    await save(page).click();
    await expect(page.getByText('Enter a cake name.')).toBeVisible();
    await expect(page.getByText('Add at least one ingredient.')).toBeVisible();
    await expect(nameField(page)).toBeFocused();
    await checkPage(page);

    await nameField(page).fill('Lemon cake');
    await expect(page.getByText('Enter a cake name.')).toHaveCount(0);
    await search(page).fill('flour');
    await page.keyboard.press('Enter');
    await expect(amountOf(page, FLOUR)).toBeFocused();
    await expect(page.getByText('Add at least one ingredient.')).toHaveCount(0);
    await expect(page.getByText('Enter an amount above 0.')).toHaveCount(0);
    await save(page).click();
    await expect(page.getByText('Enter an amount above 0.')).toBeVisible();
    await expect(amountOf(page, FLOUR)).toBeFocused();
    await checkPage(page);
    expect(await count(client)).toBe(1);
  });

  test('the recipe of a cake fits, open and closed', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await expect(h1(page, 'Edit recipe')).toBeVisible();
    await expect(rows(page)).toHaveCount(5);
    await expect(row(page, CHEESE)).toContainText('6,38 €');
    await expect(totals(page)).toContainText('8,25 €');
    await expect(totals(page)).toContainText('64,89 €');
    await checkPage(page);
    // On a computer they stand beside the recipe, open.
    if (page.viewportSize()!.width < 1024) {
      await expect(page.getByText('Box 1,50 €, 60 % markup')).toBeVisible();
      await page.getByRole('button', { name: /^Costs for this cake/ }).click();
    }
    for (const label of ['Box', 'Energy', 'Delivery', 'Markup']) await expect(page.getByLabel(label, { exact: true })).toBeVisible();
    await amountButton(page, SUGAR).click();
    await expect(amountOf(page, SUGAR)).toBeFocused();
    await checkPage(page);
    await search(page).fill('cr');
    await expect(options(page)).toHaveCount(3);
    await checkPage(page);
  });

  test('a message never lies over Save', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    for (const width of page.viewportSize()!.width > 1000 ? [1280, 1024] : [390, 360, 320, 195]) {
      await page.setViewportSize({ width, height: 740 });
      await rows(page).nth(1).getByRole('button').click();
      await page.getByRole('button', { name: /^Remove/ }).click();
      const message = (await undo(page).locator('..').boundingBox())!;
      for (const name of ['Save', 'Cancel']) {
        const other = (await button(page, name).boundingBox())!;
        const apart = message.x + message.width <= other.x || other.x + other.width <= message.x || message.y >= other.y + other.height;
        expect(apart, `${name} at ${width}`).toBe(true);
      }
      await undo(page).click();
    }
  });

  test('the search and its whole list fit between the bars', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    if (page.viewportSize()!.width < 1000) await page.setViewportSize({ width: 195, height: 422 });
    await search(page).click();
    await page.keyboard.type('a');
    await expect(options(page)).toHaveCount(7);
    await page.waitForTimeout(100);
    const top = (await page.locator('[data-bar]').boundingBox())!;
    const field = (await search(page).boundingBox())!;
    expect(field.y).toBeGreaterThanOrEqual(top.y + top.height);
    if (page.viewportSize()!.width > 1000) {
      const last = (await options(page).last().boundingBox())!;
      // The amounts stand beside it there.
      expect(last.y + last.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      expect(last.x + last.width).toBeLessThanOrEqual((await totals(page).boundingBox())!.x);
    }
    await checkPage(page);
  });

  test('a cake changed on another device: both choices, and closing the question', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    const question = page.getByRole('dialog', { name: 'Which version is right?' });

    await nameField(page).fill('Mine');
    await elsewhere(client, { tinCm: 24 });
    await save(page).click();
    await expect(question).toContainText('was also changed on another device');
    await checkPage(page);
    // Closing it decides nothing.
    await question.getByRole('button', { name: 'Close' }).click();
    await expect(nameField(page)).toHaveValue('Mine');
    await save(page).click();
    await question.getByRole('button', { name: /^My version/ }).click();
    await expect(h1(page, 'Mine')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Mine'))?.tinCm).toBe(18);

    await page.getByRole('link', { name: 'Edit recipe' }).click();
    await nameField(page).fill('Mine again');
    await saveCake(client, { ...await stored(client, 'Mine'), name: 'Theirs' });
    await save(page).click();
    await question.getByRole('button', { name: /^Other device/ }).click();
    await expect(h1(page, 'Theirs')).toBeVisible();
    expect(await count(client)).toBe(1);
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
  });
});

test.describe('on a phone', () => {
  test.beforeEach(({}, info) => {
    test.skip(!['phone', 'iphone'].includes(info.project.name), 'behaviour, not layout');
  });

  test('the best match stays the one that Enter picks, wherever her finger was last', async ({ her: { page, client } }) => {
    const chosen = page.getByRole('option', { selected: true });
    await seed(client, 'sample');
    // The page moves up to show the whole list, so another option each time lies where she has tapped.
    for (const height of [640, 700, 760, 800, 860]) {
      await page.setViewportSize({ width: 440, height });
      await openNew(page);
      // A text that is left there comes back with the recipe.
      await search(page).fill('');
      await search(page).tap();
      await page.keyboard.type('ma', { delay: 60 });
      await expect(chosen).toContainText('Mascarpone');
      await page.waitForTimeout(300);
      await expect(chosen, String(height)).toContainText('Mascarpone');
    }
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Mascarpone');
  });

  test('one she turns out to have goes into the recipe, with what she has just paid for it', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await search(page).tap();
    await page.keyboard.type('Farine');
    await page.getByRole('option', { name: 'Add “Farine” to the pantry' }).tap();
    const form = page.getByRole('dialog');
    await form.getByRole('textbox', { name: 'Ingredient', exact: true }).fill(FLOUR);
    await form.getByLabel('What did you pay?').fill('0,99');
    await form.getByRole('button', { name: 'Change it' }).tap();
    await expect(form.getByRole('heading')).toHaveText('Edit ingredient');
    await page.waitForTimeout(400);
    await form.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(form).toHaveCount(0);
    await expect(amountOf(page, FLOUR)).toBeFocused();
    await expect(rows(page)).toHaveCount(1);
    await expect.poll(async () => (await loadWorkspace(client)).ingredients.filter(({ name }) => name === FLOUR)).toMatchObject([{ price: 0.99, amount: 1, unit: 'kg' }]);
  });

  test('something new goes into the pantry and the recipe without leaving', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await nameField(page).fill('Lemon cake');
    await search(page).tap();
    await page.keyboard.type('Lemons');
    await page.getByRole('option', { name: 'Add “Lemons” to the pantry' }).tap();
    const form = page.getByRole('dialog');
    await expect(form.getByRole('textbox', { name: 'Ingredient', exact: true })).toHaveValue('Lemons');
    await form.getByLabel('What did you pay?').fill('1,99');
    await form.getByLabel('Package').fill('500');
    await form.getByRole('combobox', { name: 'Unit' }).selectOption('g');
    await form.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(form).toHaveCount(0);
    await expect(page).toHaveURL('/cakes/new');
    await expect(amountOf(page, 'Lemons')).toBeFocused();
    await page.keyboard.type('200');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Lemons')).toContainText('0,80 €');
    await save(page).tap();
    await expect(h1(page, 'Lemon cake')).toBeVisible();
    const { ingredients, cakes } = await loadWorkspace(client);
    const lemons = ingredients.find(({ name }) => name === 'Lemons')!;
    expect(lemons).toMatchObject({ price: 1.99, amount: 500, unit: 'g' });
    expect(cakes.find(({ name }) => name === 'Lemon cake')!.lines).toEqual([{ ingredientId: lemons.id, amount: 200, unit: 'g' }]);
  });

  test('a first cake with an empty pantry, by keyboard alone', async ({ her: { page, client } }) => {
    await openNew(page);
    await page.keyboard.type('Bolo');
    // Past the tin and the hours.
    for (let n = 0; n < 3; n += 1) await page.keyboard.press('Enter');
    await page.keyboard.type('farinha');
    await expect(options(page)).toHaveText(['Add “farinha” to the pantry']);
    await page.keyboard.press('Enter');
    const form = page.getByRole('dialog');
    await expect(form.getByLabel('What did you pay?')).toBeFocused();
    await page.keyboard.type('0,95');
    await page.keyboard.press('Enter');
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    await expect(form.getByRole('combobox', { name: 'Unit' })).toBeFocused();
    await form.getByRole('combobox', { name: 'Unit' }).selectOption('kg');
    // The shop. Enter there saves, and the same press does nothing in the recipe.
    await page.keyboard.press('Enter');
    await expect(form).toHaveCount(0);
    await expect(amountOf(page, 'farinha')).toBeFocused();
    await expect(page.getByText('Enter an amount above 0.')).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(amountOf(page, 'farinha')).toBeFocused();
    await expect(unit(page, 'g')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type('500');
    await page.keyboard.press('Enter');
    await expect(search(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(h1(page, 'Bolo')).toBeVisible();
    const { cakes, ingredients } = await loadWorkspace(client);
    expect(cakes[0]!.lines).toEqual([{ ingredientId: ingredients[0]!.id, amount: 500, unit: 'g' }]);
  });

  test('an ingredient she closed without saving comes back with Undo', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await search(page).fill('Lemons');
    await page.keyboard.press('Enter');
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Close' }).tap();
    // Nothing typed there: nothing to say.
    await page.waitForTimeout(300);
    await expect(undo(page)).toHaveCount(0);
    await search(page).fill('Lemons');
    await page.keyboard.press('Enter');
    await form.getByLabel('What did you pay?').fill('1,99');
    await form.getByRole('button', { name: 'Close' }).tap();
    await expect(page.getByText('Lemons wasn’t saved')).toBeVisible();
    await undo(page).tap();
    await expect(form.getByRole('textbox', { name: 'Ingredient', exact: true })).toHaveValue('Lemons');
    await expect(form.getByLabel('What did you pay?')).toHaveValue('1,99');
  });

  test('an ingredient she was adding to a recipe is still there after a reload', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await nameField(page).fill('Lemon cake');
    await search(page).fill('flour');
    await page.keyboard.press('Enter');
    await page.keyboard.type('200');
    await page.keyboard.press('Enter');
    await search(page).fill('Lemons');
    await page.getByRole('option', { name: /^Add/ }).tap();
    const form = page.getByRole('dialog');
    await form.getByLabel('What did you pay?').fill('1,99');
    await page.reload();
    // The recipe first, then the ingredient.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await button(page, 'Continue').tap();
    await expect(nameField(page)).toHaveValue('Lemon cake');
    await expect(page.getByText('You were adding Lemons.')).toBeVisible();
    await expect(form.getByLabel('What did you pay?')).toHaveValue('1,99');
    await form.getByLabel('Package').fill('1');
    await form.getByRole('combobox', { name: 'Unit' }).selectOption('kg');
    await form.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(amountOf(page, 'Lemons')).toBeFocused();
    await expect(rows(page)).toHaveCount(2);
    // The closed form takes its step out of the history first.
    await expect.poll(() => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0)).toBe(0);
    // In the pantry it isn't offered again, nor while the recipe waits.
    await page.goto('/pantry');
    await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'Lemons' })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('an ingredient she was adding to a recipe is still there when the browser was killed', async ({ her: { page, client } }, info) => {
    await openNew(page, client);
    const home = new URL(page.url()).origin;
    const start = await killable(page, info.outputPath('browser'));
    const first = await start();
    try {
      await first.page.goto(`${home}/cakes/new`);
      await nameField(first.page).fill('Lemon cake');
      await search(first.page).fill('Lemons');
      await first.page.getByRole('option', { name: /^Add/ }).click();
      await first.page.evaluate(() => { Object.assign(window, { setTimeout: () => 0 }); });
      await first.page.getByLabel('What did you pay?').pressSequentially('1,99');
      await expect.poll(() => inDatabase(first.page, 'fofa-forms', 'forms')).toContain('"price":1.99');
      await expect.poll(() => inDatabase(first.page, 'fofa-drafts', 'drafts')).toContain('Lemon cake');
    } finally {
      await first.kill();
    }
    const second = await start();
    try {
      // The pantry leaves it to the recipe.
      await second.page.goto(`${home}/pantry`);
      await expect(second.page.getByRole('main').getByRole('listitem')).toHaveCount(8);
      await second.page.waitForTimeout(500);
      await expect(second.page.getByRole('dialog')).toHaveCount(0);
      await second.page.goto(`${home}/cakes/new`);
      await button(second.page, 'Continue').click();
      await expect(second.page.getByText('You were adding Lemons.')).toBeVisible();
      await expect(second.page.getByLabel('What did you pay?')).toHaveValue('1,99');
      await second.page.getByLabel('Package').fill('1');
      await second.page.getByRole('combobox', { name: 'Unit' }).selectOption('kg');
      await second.page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
      await expect(amountOf(second.page, 'Lemons')).toBeFocused();
      await expect(nameField(second.page)).toHaveValue('Lemon cake');
    } finally {
      await second.kill();
    }
  });

  test('a package amount that is missing can be entered from the recipe', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const { error } = await client.from('ingredients').update({ amount: null }).eq('name', SUGAR);
    expect(error).toBeNull();
    await page.goto(`/cakes/${(await stored(client)).id}/edit`);
    await expect(row(page, SUGAR)).toContainText('Needs a package amount');
    await expect(totals(page)).not.toContainText('Suggested price');
    await button(page, 'Enter it now').tap();
    const form = page.getByRole('dialog');
    await form.getByLabel('Package').fill('1');
    await form.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(row(page, SUGAR)).toContainText('0,16 €');
    await expect(rows(page)).toHaveCount(5);
    await expect(totals(page)).toContainText('64,89 €');
  });

  test('the unit of an open amount lies inside its field, and at 260 px under it', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    const height = page.viewportSize()!.height;
    const box = async (part: Locator) => (await part.boundingBox())!;
    for (const width of [440, 390, 360, 320, 260]) {
      await page.setViewportSize({ width, height });
      for (const [name, units] of [[SUGAR, ['g', 'kg']], ['Whipping cream', ['ml', 'L']], ['Eggs', ['pc']]] as const) {
        await amountButton(page, name).click();
        await expect(amountOf(page, name)).toBeFocused();
        const [field, own] = [await box(row(page, name).locator('[data-field]')), await box(row(page, name))];
        const texts = units.length > 1 ? row(page, name).getByRole('group', { name: 'Unit' }) : row(page, name).locator('[data-field]').getByText(units[0]!);
        for (const part of [texts, ...(units.length > 1 ? units.map((one) => unit(page, one)) : [])]) {
          const lies = await box(part);
          const where = `${await part.textContent()} at ${width}`;
          const inside = width > 260 || units.length === 1 ? field : own;
          expect(lies.x, where).toBeGreaterThanOrEqual(inside.x);
          expect(lies.x + lies.width, where).toBeLessThanOrEqual(inside.x + inside.width);
          expect(lies.y, where).toBeGreaterThanOrEqual(inside.y);
          expect(lies.y + lies.height, where).toBeLessThanOrEqual(inside.y + inside.height);
          // There is no room beside the digits.
          if (inside === own) expect(lies.y, where).toBeGreaterThanOrEqual(field.y + field.height);
        }
        // It covers no digits, and no other row.
        const digits = await amountOf(page, name).evaluate((input) => input.getBoundingClientRect().right - parseFloat(getComputedStyle(input).paddingRight));
        if (width > 260 || units.length === 1) expect(digits).toBeLessThanOrEqual((await box(texts)).x + 0.5);
        const others = await rows(page).evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ top, bottom }) => [top, bottom]));
        for (const [index, [top]] of others.entries()) if (index > 0) expect(top!).toBeGreaterThanOrEqual(others[index - 1]![1]!);
      }
    }
  });

  test('changing the unit keeps what it costs, and only g and kg are offered', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await amountButton(page, CHEESE).tap();
    await expect(amountOf(page, CHEESE)).toHaveValue('600');
    await expect(page.getByRole('group', { name: 'Unit' }).getByRole('button')).toHaveText(['g', 'kg']);
    await unit(page, 'kg').tap();
    // What she typed never changes its meaning by itself, and she can type on.
    await expect(amountOf(page, CHEESE)).toHaveValue('0,6');
    await expect(amountOf(page, CHEESE)).toBeFocused();
    await expect(row(page, CHEESE)).toContainText('6,38 €');
    await amountOf(page, CHEESE).fill('0,3');
    await expect(row(page, CHEESE)).toContainText('3,19 €');
    await amountOf(page, CHEESE).fill('0,6');
    await page.keyboard.press('Enter');
    await expect(totals(page)).toContainText('64,89 €');
    await save(page).tap();
    await expect(h1(page, CAKE)).toBeVisible();
    expect((await stored(client)).lines[0]).toMatchObject({ amount: 0.6, unit: 'kg' });
  });

  test('a removed row comes back to the same place', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    const before = await rows(page).allTextContents();
    await amountButton(page, SUGAR).tap();
    await button(page, `Remove ${SUGAR}`).tap();
    await expect(rows(page)).toHaveCount(4);
    await expect(page.getByText(`Removed ${SUGAR}`)).toBeVisible();
    await undo(page).tap();
    await expect(rows(page)).toHaveText(before);
  });

  test('a reload in the middle: Continue has everything, Discard opens the stored cake', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Half a name');
    await amountButton(page, SUGAR).tap();
    await amountOf(page, SUGAR).fill('175');
    // At once, before the pause that usually saves it.
    await page.reload();
    await expect(offer(page, 'Half a name')).toBeVisible();
    await checkPage(page);
    await button(page, 'Continue').tap();
    await expect(nameField(page)).toHaveValue('Half a name');
    await expect(row(page, SUGAR)).toContainText('175 g');

    await page.reload();
    await button(page, 'Discard').tap();
    await expect(nameField(page)).toHaveValue(CAKE);
    await expect(row(page, SUGAR)).toContainText('150 g');
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
    // Even that can be taken back.
    await undo(page).tap();
    await expect(nameField(page)).toHaveValue('Half a name');
    expect((await stored(client)).version).toBe(1);
  });

  test('so does a new cake, which the list shows first', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await nameField(page).fill('Zebra cake');
    await search(page).fill('flour');
    await page.keyboard.press('Enter');
    await page.keyboard.type('300');
    await page.reload();
    await expect(offer(page, 'Zebra cake')).toBeVisible();
    await button(page, 'Continue').tap();
    await expect(row(page, FLOUR)).toContainText('300 g');

    // Back keeps it without a word.
    await page.goto('/');
    const cards = page.getByRole('main').getByRole('listitem');
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toContainText('Zebra cake');
    await expect(cards.first()).toContainText('Unsaved changes');
    await checkPage(page);
    // She can start another one beside it.
    await page.getByRole('link', { name: 'Add cake' }).tap();
    await expect(offer(page, 'Zebra cake')).toBeVisible();
    await button(page, 'Start another cake').tap();
    await expect(nameField(page)).toHaveValue('');
    await page.goBack();
    await cards.first().getByRole('link').tap();
    await expect(nameField(page)).toHaveValue('Zebra cake');
    await save(page).tap();
    await expect(h1(page, 'Zebra cake')).toBeVisible();
    expect(await draftsOnPhone(page)).toEqual([]);
  });

  test('Cancel leaves at once, and Undo brings the edit back', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await cancel(page).tap();
    await expect(h1(page, CAKE)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.getByText('Changes discarded')).toHaveCount(0);

    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await nameField(page).fill('Other name');
    await keptOnPhone(page, 'Other name');
    await cancel(page).tap();
    await expect(h1(page, CAKE)).toBeVisible();
    await expect(page.getByText('Changes discarded')).toBeVisible();
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
    await undo(page).tap();
    await expect(nameField(page)).toHaveValue('Other name');
    await keptOnPhone(page, 'Other name');
  });

  test('going back keeps the edit without asking, and the list says so', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Other name');
    await page.goBack();
    await expect(h1(page, CAKE)).toBeVisible();
    await expect(page.getByText('Changes discarded')).toHaveCount(0);
    await page.goBack();
    const card = page.getByRole('main').getByRole('listitem').filter({ hasText: CAKE });
    await expect(card).toContainText('Unsaved changes');
    await card.getByRole('link').tap();
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await expect(offer(page, 'Other name')).toBeVisible();
  });

  test('offline she types on, and online again it saves', async ({ her: { page, client }, context }) => {
    await openEdit(page, client);
    await context.setOffline(true);
    await expect(line(page)).toHaveText('You’re offline');
    await expect(save(page)).toBeDisabled();
    // The line says what that means here.
    await line(page).tap();
    const sheet = page.getByRole('dialog', { name: 'You’re offline' });
    await expect(sheet).toContainText('Keep typing. It’s kept on this phone. Save when you’re back online.');
    await sheet.getByRole('button', { name: 'Close' }).tap();
    await nameField(page).fill('Typed offline');
    await search(page).fill('pist');
    await page.keyboard.press('Enter');
    await page.keyboard.type('50');
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(6);
    await context.setOffline(false);
    await expect(save(page)).toBeEnabled({ timeout: 15_000 });
    await save(page).tap();
    await expect(h1(page, 'Typed offline')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Typed offline'))?.lines.length).toBe(6);
  });

  test('editing starts only with a connection', async ({ her: { page, client }, context }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await page.getByRole('main').getByRole('link').filter({ hasText: CAKE }).tap();
    await context.setOffline(true);
    await expect(line(page)).toHaveText('You’re offline');
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await expect(page.getByText('You can edit this recipe as soon as you’re online again.')).toBeVisible();
    await expect(nameField(page)).toHaveCount(0);
    await checkPage(page);
    await context.setOffline(false);
    await expect(nameField(page)).toHaveValue(CAKE, { timeout: 15_000 });
  });

  test('a save whose reply is lost ends as saved, without a question', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Saved twice');
    await page.route(SAVE, loseReply);
    await save(page).tap();
    await expect(button(page, 'Try again')).toBeVisible();
    await expect(page.getByText(/Not saved yet/).first()).toBeVisible();
    await expect(nameField(page)).toHaveValue('Saved twice');
    await page.unroute(SAVE);
    await button(page, 'Try again').tap();
    await expect(h1(page, 'Saved twice')).toBeVisible();
    await expect(page.getByText('Saved twice saved')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await stored(client, 'Saved twice')).toMatchObject({ version: 2 });
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
  });

  test('a save that is refused keeps everything', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Refused');
    await page.route(SAVE, (route) => route.fulfill({ status: 400, json: { code: '22023', message: 'invalid_cake' } }));
    await save(page).tap();
    await expect(page.getByText('Couldn’t save. Nothing was changed.')).toBeVisible();
    await expect(button(page, 'Try again')).toBeEnabled();
    await expect(nameField(page)).toHaveValue('Refused');
    // The shell doesn't say it a second time.
    await expect(page.getByText(/Couldn’t save your change/)).toHaveCount(0);
    await checkPage(page);
    await page.unroute(SAVE);
    await nameField(page).fill('Accepted');
    await button(page, 'Try again').tap();
    await expect(h1(page, 'Accepted')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Accepted'))?.version).toBe(2);
  });

  /** Saves are answered only once the gate opens. */
  async function hold(page: Page) {
    let open = () => {};
    const opened = new Promise<void>((done) => { open = done; });
    await page.route(SAVE, async (route) => { await opened; await route.continue().catch(() => {}); });
    return { open: () => open() };
  }

  test('a price she changes during an unfinished edit stays, without a question', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('New name');
    await keptOnPhone(page, 'New name');
    await page.goBack();
    const price = page.getByLabel('What will you charge?');
    await price.fill('70');
    await price.press('Enter');
    await expect.poll(async () => (await stored(client)).myPrice).toBe(70);
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await expect(page.getByText('The cake was changed after that')).toHaveCount(0);
    await button(page, 'Continue').tap();
    await save(page).tap();
    await expect(h1(page, 'New name')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await stored(client, 'New name')).toMatchObject({ myPrice: 70 });
  });

  test('a price she takes back while the recipe is open stays taken back, also when she saves twice on a bad line', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await elsewhere(client, { myPrice: 65 });
    await page.goto('/');
    await page.getByRole('main').getByRole('link').filter({ hasText: CAKE }).click();
    const price = page.getByLabel('What will you charge?');
    await price.fill('70');
    await price.press('Enter');
    await expect.poll(async () => (await stored(client)).myPrice).toBe(70);
    await page.getByRole('link', { name: 'Edit recipe' }).click();
    await nameField(page).fill('First');
    await undo(page).tap();
    await expect.poll(async () => (await stored(client)).myPrice).toBe(65);

    await page.route(SAVE, (route) => route.abort());
    await save(page).tap();
    await expect(button(page, 'Try again')).toBeVisible();
    await nameField(page).fill('First and more');
    await button(page, 'Try again').tap();
    await expect(button(page, 'Try again')).toBeEnabled();
    await page.unroute(SAVE);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(async () => (await loadWorkspace(client)).cakes.map(({ name, myPrice }) => [name, myPrice])).toEqual([['First and more', 65]]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a price from another device stays too, when she saves the recipe', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('New name');
    await elsewhere(client, { myPrice: 80, onMenu: true });
    await save(page).tap();
    await expect(h1(page, 'New name')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => stored(client, 'New name')).toMatchObject({ myPrice: 80, onMenu: true });
  });

  for (const which of ['a stored cake', 'a new cake'] as const) {
    test(`typed on during a save of ${which}, and reloaded: nothing is lost, and nobody else is blamed`, async ({ her: { page, client } }) => {
      if (which === 'a stored cake') await openEdit(page, client);
      else {
        await openNew(page, client);
        await search(page).fill('flour');
        await page.keyboard.press('Enter');
        await page.keyboard.type('100');
        await page.keyboard.press('Enter');
      }
      await nameField(page).fill('First');
      const gate = await hold(page);
      await save(page).tap();
      await nameField(page).fill('First and more');
      gate.open();
      await expect.poll(() => stored(client, 'First')).toBeTruthy();
      await expect(save(page)).toBeEnabled();
      await page.reload();
      await expect(offer(page, 'First and more')).toBeVisible();
      await expect(page.getByText('The cake was changed after that')).toHaveCount(0);
      await button(page, 'Continue').tap();
      await save(page).tap();
      await expect(h1(page, 'First and more')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await stored(client, 'First')).toBeUndefined();
      expect(await count(client)).toBe(which === 'a new cake' ? 2 : 1);
    });
  }

  test('“1.200” g is twelve hundred, and “1.250” kg one and a quarter', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await amountButton(page, CHEESE).tap();
    await amountOf(page, CHEESE).fill('1.200');
    await expect(row(page, CHEESE)).toContainText('12,76 €');
    await unit(page, 'kg').tap();
    await expect(row(page, CHEESE)).toContainText('12,76 €');
    await amountOf(page, CHEESE).fill('1.250');
    await expect(row(page, CHEESE)).toContainText('13,29 €');
    await page.keyboard.press('Enter');
    await save(page).tap();
    await expect(h1(page, CAKE)).toBeVisible();
    expect((await stored(client)).lines[0]).toMatchObject({ amount: 1.25, unit: 'kg' });
  });

  test('Cancel during a save leaves, and says that it is saved', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Sent');
    const gate = await hold(page);
    await save(page).tap();
    await cancel(page).tap();
    await expect(h1(page, 'Sent')).toBeVisible();
    await expect(page.getByText('Changes discarded')).toHaveCount(0);
    gate.open();
    await expect(page.getByText('Sent saved')).toBeVisible();
    expect(await stored(client, 'Sent')).toMatchObject({ version: 2 });
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
  });

  test('a tap on a row counts, also when the list of suggestions was open', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    for (const away of [false, true]) {
      await page.setViewportSize({ width: 390, height: 844 });
      await search(page).tap();
      if (away) {
        // The keyboard comes, and she puts it away.
        await page.setViewportSize({ width: 390, height: 524 });
        await page.waitForTimeout(200);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(700);
        await expect(options(page)).toHaveCount(0);
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const box = (await rows(page).nth(3).boundingBox())!;
      await page.touchscreen.tap(box.x + 120, box.y + 20);
      await expect(amountOf(page, 'Whipping cream 33% 500 ml')).toBeFocused();
      await page.keyboard.press('Enter');
    }
  });

  test('text left in the search is not dropped by Save', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await search(page).fill('mascar');
    await save(page).tap();
    await expect(page.getByText('“mascar” isn’t in the recipe yet. Pick it, or clear it.')).toBeVisible();
    await expect(search(page)).toBeFocused();
    await expect(options(page).first()).toContainText('Mascarpone');
    expect((await stored(client)).version).toBe(1);
    await button(page, 'Clear search').tap();
    await expect(page.getByText(/isn’t in the recipe yet/)).toHaveCount(0);
    await nameField(page).fill('Cleared');
    await save(page).tap();
    await expect(h1(page, 'Cleared')).toBeVisible();
  });

  for (const where of ['open', 'kept'] as const) {
    test(`Undo of an older Cancel doesn’t replace a newer edit that is ${where}`, async ({ her: { page, client } }) => {
      await openEdit(page, client);
      await nameField(page).fill('Version A');
      await cancel(page).tap();
      await expect(page.getByText('Changes discarded')).toBeVisible();
      await page.getByRole('link', { name: 'Edit recipe' }).tap();
      await nameField(page).fill('Version B');
      if (where === 'kept') {
        await page.goBack();
        await expect(h1(page, CAKE)).toBeVisible();
      }
      await undo(page).tap();
      await expect(page.getByText('You’ve changed this cake again since. That stays.')).toBeVisible();
      if (where === 'kept') await button(page, 'Continue').tap();
      await expect(nameField(page)).toHaveValue('Version B');
      await expect.poll(async () => (await draftsOnPhone(page)).map(({ cake }) => cake.name)).toEqual(['Version B']);
    });
  }

  test('a new ingredient that is refused keeps its name, and can be tried again', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await nameField(page).fill('With cinnamon');
    await page.route('**/rest/v1/ingredients*', (route) => (route.request().method() === 'POST'
      ? route.fulfill({ status: 400, json: { code: '22023', message: 'no' } }) : route.continue()));
    await search(page).fill('canela 40 g');
    await page.keyboard.press('Enter');
    const form = page.getByRole('dialog', { name: 'Add ingredient' });
    await form.getByLabel('What did you pay?').fill('3');
    // The hint about the size is there as soon as the name is empty.
    await form.getByRole('textbox', { name: 'Ingredient', exact: true }).fill('');
    await expect(form.getByText('End with the size, like “Farinha 1 kg”.')).toBeVisible();
    await form.getByRole('textbox', { name: 'Ingredient', exact: true }).fill('Canela 40 g');
    await form.getByLabel('Package').focus();
    await form.getByRole('button', { name: 'Save', exact: true }).tap();
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Canela 40 g')).toContainText('It couldn’t be added to your pantry.');
    await expect(row(page, 'Canela 40 g')).toContainText('5 g');
    // Also after a reload.
    await stepGone(page);
    await page.reload();
    await button(page, 'Continue').tap();
    await expect(row(page, 'Canela 40 g')).toContainText('It couldn’t be added to your pantry.');
    await page.unroute('**/rest/v1/ingredients*');
    await row(page, 'Canela 40 g').getByRole('button', { name: 'Try again' }).tap();
    await expect(form.getByLabel('What did you pay?')).toHaveValue('3,00');
    await form.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(row(page, 'Canela 40 g')).toContainText('0,38 €');
    await expect(rows(page)).toHaveCount(1);
    await save(page).tap();
    await expect(h1(page, 'With cinnamon')).toBeVisible();
  });

  const refuse = (route: Route) => route.fulfill({ status: 400, json: { code: '22023', message: 'invalid_cake' } });

  test('a refused version is offered once, and gone when a later one is saved', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Refused');
    await page.route(SAVE, refuse);
    await save(page).tap();
    await expect(page.getByText('Couldn’t save. Nothing was changed.')).toBeVisible();
    await page.reload();
    await expect(offer(page, 'Refused')).toBeVisible();
    await button(page, 'Continue').tap();
    await nameField(page).fill('Better');
    await page.unroute(SAVE);
    await save(page).tap();
    await expect(h1(page, 'Better')).toBeVisible();
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await expect(nameField(page)).toHaveValue('Better');

    // Discarding it is also said once.
    await nameField(page).fill('Refused again');
    await page.route(SAVE, refuse);
    await save(page).tap();
    await expect(page.getByText('Couldn’t save. Nothing was changed.')).toBeVisible();
    await page.reload();
    await button(page, 'Discard').tap();
    await expect(nameField(page)).toHaveValue('Better');
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
    await expect(page.getByText(/Couldn’t save your change/)).toHaveCount(0);
  });

  test('Cancel after the question about another device leaves nothing behind', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Mine');
    await elsewhere(client, { tinCm: 24 });
    await save(page).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap();
    await cancel(page).tap();
    await expect(page.getByText('Changes discarded')).toBeVisible();
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
    await page.waitForTimeout(300);
    await expect(page.getByText(/Couldn’t save your change/)).toHaveCount(0);
    await expect(page.getByRole('main')).toContainText('24 cm');
  });

  test('a row she removed comes back with Undo also after saving', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await amountButton(page, SUGAR).tap();
    await button(page, `Remove ${SUGAR}`).tap();
    await save(page).tap();
    await expect(h1(page, CAKE)).toBeVisible();
    // That it is saved is said first, and then the row can still be brought back.
    await expect(page.getByText(`${CAKE} saved`)).toBeVisible({ timeout: 3000 });
    await undo(page).tap();
    await expect(rows(page)).toHaveCount(5);
    await expect(rows(page).nth(1)).toContainText(SUGAR);
    await save(page).tap();
    await expect(h1(page, CAKE)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await stored(client)).lines.length).toBe(5);
  });

  test('the phone’s keyboard never closes from one ingredient to the next', async ({ her: { page, client } }) => {
    await openNew(page, client);
    await search(page).tap();
    // Whatever has the focus at each drawing. Without a text field the keyboard would go.
    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const look = () => { seen.add(document.activeElement!.tagName); requestAnimationFrame(look); };
      look();
    });
    await page.keyboard.type('flour');
    await options(page).first().tap();
    await expect(amountOf(page, FLOUR)).toBeFocused();
    await page.keyboard.type('0,5');
    await unit(page, 'kg').tap();
    await expect(amountOf(page, FLOUR)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(search(page)).toBeFocused();
    await page.keyboard.type('Lemons 1 kg');
    await page.getByRole('option', { name: /^Add/ }).tap();
    const form = page.getByRole('dialog');
    await expect(form.getByLabel('What did you pay?')).toBeFocused();
    await page.keyboard.type('1,99');
    await page.keyboard.press('Enter');
    await expect(form.getByLabel('Package')).toBeFocused();
    await form.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(amountOf(page, 'Lemons 1 kg')).toBeFocused();
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual(['INPUT']);
  });

  test('typed on during a save that is refused: a later save clears both, also after a restart', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Sent');
    let answer = () => {};
    const asked = new Promise<void>((done) => { answer = done; });
    await page.route(SAVE, async (route) => { await asked; await refuse(route); });
    await save(page).tap();
    await nameField(page).fill('Sent and more');
    answer();
    await expect(page.getByText('Couldn’t save. Nothing was changed.')).toBeVisible();
    await page.reload();
    await expect(offer(page, 'Sent and more')).toBeVisible();
    await button(page, 'Continue').tap();
    await page.unroute(SAVE);
    await nameField(page).fill('Arrived');
    await save(page).tap();
    await expect(h1(page, 'Arrived')).toBeVisible();
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
    await expect(line(page)).toHaveCount(0);
  });

  test('a save that never arrived, and then a price from another device: no question', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Waited');
    await page.route(SAVE, (route) => route.abort());
    await save(page).tap();
    await expect(button(page, 'Try again')).toBeVisible();
    await elsewhere(client, { myPrice: 70 });
    await page.unroute(SAVE);
    await button(page, 'Try again').tap();
    await expect(h1(page, 'Waited')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await stored(client, 'Waited')).toMatchObject({ myPrice: 70 });
  });

  test('the question shows the price that will be stored', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Mine');
    await elsewhere(client, { myPrice: 70, tinCm: 24 });
    await save(page).tap();
    const question = page.getByRole('dialog', { name: 'Which version is right?' });
    await expect(question).toContainText('The recipe of Basque cheesecake was also changed on another device. Which one do you want to keep?');
    await expect(question.getByRole('button', { name: 'My version: “Mine”, 18 cm, 70,00 €' })).toBeVisible();
    await expect(question.getByRole('button', { name: 'Other device: “Basque cheesecake”, 24 cm, 70,00 €' })).toBeVisible();
    await question.getByRole('button', { name: /^My version/ }).tap();
    await expect(h1(page, 'Mine')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Mine'))?.myPrice).toBe(70);
  });

  test('no price is suggested while a cost is below 0', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await page.getByLabel('Your hours').fill('-2');
    await expect(totals(page)).not.toContainText('Suggested price');
    await page.getByLabel('Your hours').fill('2');
    await expect(totals(page)).toContainText('Suggested price');
  });

  test('what she types while it saves is not lost', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('First');
    let open = () => {};
    const opened = new Promise<void>((done) => { open = done; });
    await page.route(SAVE, async (route) => { await opened; await route.continue(); });
    await save(page).tap();
    await nameField(page).fill('First and more');
    open();
    await expect.poll(async () => (await stored(client, 'First'))?.version).toBe(2);
    await expect(save(page)).toBeEnabled();
    await expect(nameField(page)).toHaveValue('First and more');
    await save(page).tap();
    await expect(h1(page, 'First and more')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a cake deleted on another device: a new cake, or nothing', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    const question = page.getByRole('dialog', { name: 'This cake was deleted on another device' });
    await nameField(page).fill('Rescued');
    await deleteElsewhere(client, 'cakes', CAKE);
    await save(page).tap();
    await expect(question).toBeVisible();
    await checkPage(page);
    await question.getByRole('button', { name: 'Save it as a new cake' }).tap();
    await expect(h1(page, 'Rescued')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Rescued'))?.version).toBe(1);

    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await nameField(page).fill('Given up');
    await deleteElsewhere(client, 'cakes', 'Rescued');
    await save(page).tap();
    await question.getByRole('button', { name: 'Discard my changes' }).tap();
    await expect(h1(page, 'Cakes')).toBeVisible();
    expect(await count(client)).toBe(0);
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
  });

  test('an ingredient that left the pantry says so, and the cake still saves', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await deleteElsewhere(client, 'ingredients', SUGAR);
    const { id } = await stored(client);
    await page.goto(`/cakes/${id}/edit`);
    await expect(row(page, SUGAR)).toContainText('Not in your pantry');
    await expect(row(page, SUGAR)).toContainText('0,16 €');
    await search(page).fill('sugar');
    await expect(options(page)).toHaveText(['Add “sugar” to the pantry']);
    await button(page, 'Clear search').tap();
    await nameField(page).fill('Still saves');
    await save(page).tap();
    await expect(h1(page, 'Still saves')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Still saves'))?.lines.length).toBe(5);
  });

  for (const where of ['a new cake', 'a stored cake'] as const) {
    test(`her sign-in ends under ${where}, and a new one leads back to it`, async ({ her: { page, client } }) => {
      if (where === 'a new cake') await openNew(page, client);
      else await openEdit(page, client);
      await nameField(page).fill('Before signing in');
      await search(page).fill('flour');
      await page.keyboard.press('Enter');
      await page.keyboard.type('250');
      const session = await page.evaluate(() => Object.entries(localStorage).find(([key]) => key.endsWith('-auth-token'))!);
      // Without waiting for the draft.
      await expireSession(page, { refreshToken: 'gone' });
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
      await expect(button(page, 'Sign in with Google')).toBeVisible({ timeout: 15_000 });
      // Google always returns to the start page.
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), session);
      await page.goto('/');
      await expect(nameField(page)).toHaveValue('Before signing in');
      await expect(rows(page).last()).toContainText('250 g');
      await save(page).tap();
      await expect(h1(page, 'Before signing in')).toBeVisible();
    });
  }

  test('only addresses of this app are followed after signing in', async ({ page }) => {
    const session = await sessionFor(true);
    for (const address of ['//example.com', 'https://example.com/cakes/new', '/cakes/new/../../x', '/nowhere']) {
      await page.goto('/');
      await page.evaluate(([[key, value], path]) => {
        localStorage.setItem(key, value);
        sessionStorage.setItem('fofa-return', JSON.stringify({ path }));
      }, [session, address] as const);
      await page.goto('/');
      await expect(h1(page, 'Cakes')).toBeVisible();
      await expect(page).toHaveURL('/');
      await page.evaluate(() => localStorage.clear());
    }
  });

  test('a draft older than the stored cake says so', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Older');
    await keptOnPhone(page, 'Older');
    await elsewhere(client, { name: 'Newer' });
    await page.reload();
    await expect(offer(page, 'Older')).toBeVisible();
    await expect(page.getByText('The cake was changed after that')).toBeVisible();
    await button(page, 'Continue').tap();
    await expect(nameField(page)).toHaveValue('Older');
    await save(page).tap();
    await expect(page.getByRole('dialog', { name: 'Which version is right?' })).toBeVisible();
  });

  test('a price from the cake page is not an unfinished edit', async ({ her: { page, client, account } }) => {
    await openEdit(page, client);
    const cake = await stored(client);
    // As an earlier version of the cake page kept it.
    await page.evaluate(({ id, cake }) => new Promise<void>((resolve) => {
      const open = indexedDB.open('fofa-drafts');
      open.onupgradeneeded = () => open.result.createObjectStore('drafts');
      open.onsuccess = () => {
        const write = open.result.transaction('drafts', 'readwrite');
        write.objectStore('drafts').put({ cake: { ...cake, myPrice: 70 }, changedAt: new Date().toISOString(), source: 'price' }, `${id}/${cake.id}/price`);
        write.oncomplete = () => { open.result.close(); resolve(); };
      };
    }), { id: account.id, cake });
    await cancel(page).tap();
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await expect(nameField(page)).toHaveValue(CAKE);
    await expect(button(page, 'Continue')).toHaveCount(0);
  });

  test('“Look at it” opens her unsaved version at once', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('Hers');
    let open = () => {};
    const opened = new Promise<void>((done) => { open = done; });
    await page.route(SAVE, async (route) => {
      await opened;
      await route.fulfill({ status: 400, json: { code: '22023', message: 'invalid_cake' } });
    });
    await save(page).tap();
    // She has left before the answer comes.
    await page.goBack();
    await expect(h1(page, 'Hers')).toBeVisible();
    open();
    await line(page).tap();
    const sheet = page.getByRole('dialog', { name: 'Not saved' });
    await expect(sheet).toContainText(`Your changes to ${CAKE} weren’t saved. They’re kept on this phone.`);
    await sheet.getByRole('button', { name: 'Look at it' }).tap();
    await expect(nameField(page)).toHaveValue('Hers');
    await page.unroute(SAVE);
    await save(page).tap();
    await expect(h1(page, 'Hers')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Hers'))?.version).toBe(2);
    await expect.poll(() => draftsOnPhone(page)).toEqual([]);
  });

  test('a cost she empties is never saved as nothing', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await page.getByRole('button', { name: /^Costs for this cake/ }).tap();
    await page.getByLabel('Markup').fill('');
    await page.getByRole('button', { name: /^Costs for this cake/ }).tap();
    await save(page).tap();
    await expect(page.getByText('Enter 0 or more for the markup.')).toBeVisible();
    await expect(page.getByLabel('Markup')).toBeFocused();
    await page.getByLabel('Markup').fill('60');
    await page.getByLabel('Your hours').fill('');
    await expect(totals(page)).not.toContainText('Suggested price');
    await save(page).tap();
    await expect(page.getByText('Enter 0 or more for the hours.')).toBeVisible();
    await expect(page.getByLabel('Your hours')).toBeFocused();
    await page.getByLabel('Your hours').fill('3');
    await page.getByLabel('Tin size').fill('about 20');
    await save(page).tap();
    await expect(page.getByText('Enter a tin size above 0.')).toBeVisible();
    await expect(page.getByLabel('Tin size')).toHaveValue('about 20');
    expect((await stored(client)).version).toBe(1);
    // No tin at all is fine.
    await page.getByLabel('Tin size').fill('');
    await save(page).tap();
    await expect(h1(page, CAKE)).toBeVisible();
    await expect.poll(() => stored(client)).toMatchObject({ labourHours: 3, tinCm: null });
  });

  test('calm: no drawing in the form’s head, and the bar is quiet until there is a price', async ({ her: { page, client } }) => {
    await openNew(page, client);
    const places = () => page.evaluate(() => ['h1', 'input', '[role=combobox]']
      .map((what) => { const { x, y, width, height } = document.querySelector(what)!.getBoundingClientRect(); return [x, y, width, height]; }));
    const before = await places();
    const low = (await totals(page).boundingBox())!.height;
    const colour = () => totals(page).evaluate((bar) => getComputedStyle(bar).backgroundColor);
    await expect.poll(colour).toBe('rgb(255, 255, 255)');
    await nameField(page).fill('Pistachio cheesecake');
    expect(await places()).toEqual(before);
    await expect(page.getByRole('main').locator('svg[viewBox="0 0 200 160"]')).toHaveCount(0);
    await search(page).focus();
    await add(page, 'flour', '100');
    await expect.poll(colour).toBe('rgb(58, 15, 34)');
    expect((await totals(page).boundingBox())!.height).toBeGreaterThan(low);
  });

  test('with the keyboard open: the search, its best matches and what it costs so far', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    for (const [width, height] of [[390, 510], [360, 440]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await search(page).tap();
      await page.setViewportSize({ width, height });
      await search(page).fill('');
      await page.keyboard.type('a');
      await expect(options(page).first()).toBeVisible();
      await expect.poll(async () => {
        const bar = (await totals(page).boundingBox())!;
        const field = (await search(page).boundingBox())!;
        const third = (await options(page).nth(2).boundingBox())!;
        const top = (await page.locator('[data-bar]').boundingBox())!;
        return field.y >= top.y + top.height && third.y + third.height <= bar.y && bar.y + bar.height <= height;
      }).toBe(true);
      // The same while she types the amount.
      await page.keyboard.press('Enter');
      const amount = page.getByRole('textbox', { name: /^Amount of/ });
      await expect(amount).toBeFocused();
      await expect.poll(async () => {
        const bar = (await totals(page).boundingBox())!;
        const field = (await amount.boundingBox())!;
        return field.y > 60 && field.y + field.height <= bar.y;
      }).toBe(true);
      await page.keyboard.type('5');
      await page.keyboard.press('Enter');
    }
  });

  /** With the keyboard open, as it is while she enters a cake. */
  async function entering(page: Page, client: SupabaseClient, size: [number, number] = [390, 844]) {
    await seed(client, 'sample');
    await page.goto('/');
    await page.getByRole('link', { name: 'Add cake' }).tap();
    await expect(nameField(page)).toBeFocused();
    const [width, height] = size;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(100);
    await page.setViewportSize({ width, height: height - 300 });
    await nameField(page).fill('Evening cake');
    await search(page).focus();
    for (const [text, amount] of [['flour', '250'], ['egg', '4'], ['sug', '150']]) await add(page, text!, amount!);
  }

  test('Continue leads back to the search, with what she had typed there', async ({ her: { page, client } }) => {
    await entering(page, client);
    await page.setViewportSize({ width: 390, height: 844 });
    await search(page).fill('mas');
    await page.reload();
    await button(page, 'Continue').tap();
    await expect(search(page)).toBeFocused();
    await expect(search(page)).toHaveValue('mas');
    await expect(options(page).first()).toContainText('Mascarpone');
    await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
    await expect(options(page).first()).toBeInViewport();
    // It belongs to that cake, and doesn't come along into another one.
    await page.reload();
    await button(page, 'Start another cake').tap();
    await expect(search(page)).toHaveValue('');
    // Nor does it come back once she has discarded that cake.
    await page.goBack();
    await page.getByRole('main').getByRole('listitem').first().getByRole('link').tap();
    await expect(nameField(page)).toHaveValue('Evening cake');
  });

  test('setting the price doesn’t end the evening', async ({ her: { page, client } }) => {
    test.setTimeout(60_000);
    await entering(page, client);
    await page.setViewportSize({ width: 390, height: 844 });
    await save(page).tap();
    await expect(button(page, 'Add another')).toBeVisible();
    // She thinks about it for longer than a message lasts.
    await page.waitForTimeout(11_000);
    await expect(button(page, 'Add another')).toBeVisible();
    const price = page.getByLabel('What will you charge?');
    await price.fill('49');
    await price.press('Enter');
    await expect(page.getByText('Price saved')).toBeVisible();
    await expect(undo(page)).toBeVisible();
    await expect(button(page, 'Add another')).toHaveCount(0);
    await expect(button(page, 'Add another')).toBeVisible({ timeout: 15_000 });
    // Only here.
    await page.goBack();
    await expect(h1(page, 'Cakes')).toBeVisible();
    await expect(button(page, 'Add another')).toHaveCount(0);
  });

  test('a price saved just before the next form says only that', async ({ her: { page, client } }) => {
    await entering(page, client);
    await page.setViewportSize({ width: 390, height: 844 });
    await save(page).tap();
    const price = page.getByLabel('What will you charge?');
    await price.fill('49');
    await price.press('Enter');
    await expect(page.getByText('Price saved')).toBeVisible();
    await page.goBack();
    await page.getByRole('link', { name: 'Add cake' }).tap();
    await expect(h1(page, 'New cake')).toBeVisible();
    await expect(undo(page).locator('..')).toHaveText('Price savedUndo');
  });

  test('correcting an earlier amount leads back to the search', async ({ her: { page, client } }) => {
    await entering(page, client);
    await amountButton(page, FLOUR).tap();
    await expect(amountOf(page, FLOUR)).toBeFocused();
    await page.keyboard.type('220');
    // And from there to another one.
    await amountButton(page, 'Eggs').tap();
    await expect(amountOf(page, 'Eggs M · dozen')).toBeFocused();
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');
    await expect(search(page)).toBeFocused();
    await expect(row(page, FLOUR)).toContainText('220 g');
    await expect(row(page, 'Eggs')).toContainText('5 pc');

    // Once she has put the keyboard away, Enter only closes the row.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(search(page)).not.toBeFocused();
    await amountButton(page, FLOUR).tap();
    await page.keyboard.press('Enter');
    await expect(rows(page).getByRole('textbox')).toHaveCount(0);
    await expect(search(page)).not.toBeFocused();
  });

  test('the suggestions go when she looks at something else', async ({ her: { page, client } }) => {
    await entering(page, client);
    const costs = page.getByRole('button', { name: /^Costs for this cake/ });
    await expect(options(page).first()).toBeVisible();
    // Scrolling the list itself keeps it: it may be longer than the screen.
    await options(page).first().dispatchEvent('touchmove');
    await expect(options(page).first()).toBeVisible();
    await page.getByRole('heading', { name: 'Ingredients' }).dispatchEvent('touchmove');
    await expect(options(page)).toHaveCount(0);
    await expect(search(page)).toBeFocused();
    await costs.tap();
    await expect(page.getByLabel('Markup')).toBeVisible();
    // Typing brings it back, and a tap elsewhere closes it.
    await search(page).tap();
    await expect(options(page).first()).toBeVisible();
    await page.getByRole('heading', { name: 'Ingredients' }).tap();
    await expect(options(page)).toHaveCount(0);
  });

  test('from one cake to the next', async ({ her: { page, client } }) => {
    await entering(page, client);
    await save(page).tap();
    await expect(h1(page, 'Evening cake')).toBeVisible();
    await expect(page.getByText('Evening cake saved')).toBeVisible();
    await button(page, 'Add another').tap();
    await expect(h1(page, 'New cake')).toBeVisible();
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toHaveValue('');
    await expect(rows(page)).toHaveCount(0);
    await nameField(page).fill('Second cake');
    await search(page).focus();
    await add(page, 'flour', '100');
    await save(page).tap();
    await expect(h1(page, 'Second cake')).toBeVisible();
    // The news about a cake doesn't lie over the next form.
    await page.goBack();
    await expect(h1(page, 'Cakes')).toBeVisible();
    await expect(page.getByText('Second cake saved')).toBeVisible();
    await page.getByRole('link', { name: 'Add cake' }).tap();
    await expect(nameField(page)).toBeFocused();
    await expect(page.getByText('Second cake saved')).toHaveCount(0);
    expect((await loadWorkspace(client)).cakes.map(({ name }) => name)).toEqual([CAKE, 'Evening cake', 'Second cake']);
  });

  test('on a small phone with the keyboard: the row she added, the search and four matches', async ({ her: { page, client }, browserName }) => {
    // Safari's address needs some of an iPhone's screen.
    const height = browserName === 'webkit' ? 380 : 340;
    await entering(page, client, [360, height + 300]);
    await page.keyboard.type('a');
    await expect(options(page).nth(3)).toBeVisible();
    await expect.poll(async () => {
      const bar = (await page.locator('[data-bar]').boundingBox())!;
      const last = (await rows(page).last().boundingBox())!;
      const fourth = (await options(page).nth(3).boundingBox())!;
      const total = (await totals(page).boundingBox())!;
      return [last.y >= bar.y + bar.height, fourth.y + fourth.height <= total.y, total.y + total.height <= height];
    }).toEqual([true, true, true]);
    await expect(totals(page)).toContainText('Suggested price');
  });

  test('a cost of less than a cent says so', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await amountButton(page, SUGAR).tap();
    await amountOf(page, SUGAR).fill('2');
    await expect(row(page, SUGAR)).toContainText('less than 0,01 €');
  });

  test('very large amounts don’t run into each other', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await amountButton(page, CHEESE).tap();
    await amountOf(page, CHEESE).fill('999999999999');
    await page.keyboard.press('Enter');
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 740 });
      const [first, second] = await totals(page).getByRole('definition').evaluateAll((all) => all.map((one) => {
        const range = document.createRange();
        range.selectNodeContents(one);
        const { left, right } = one.getBoundingClientRect();
        return { left, right, fits: one.scrollWidth <= one.clientWidth + 1 };
      }));
      expect(first!.right).toBeLessThanOrEqual(second!.left);
      expect([first!.fits, second!.fits]).toEqual([true, true]);
    }
    await checkPage(page);
  });

  test('back from an unfinished cake, the list knows it from its first moment', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await page.getByRole('link', { name: 'Add cake' }).tap();
    await nameField(page).fill('Half a cake');
    // What the first card says at each drawing: nothing may move under her finger.
    await page.evaluate(() => {
      const first: string[] = [];
      Object.assign(window, { first });
      const look = () => {
        const text = document.querySelector('main li [data-name]')?.textContent;
        if (text && first.at(-1) !== text) first.push(text);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goBack();
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as { first: string[] }).first)).toEqual(['Half a cake']);
  });

  test('before she types, the search offers what she uses most', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const { ingredients } = await loadWorkspace(client);
    const butter = ingredients.find(({ name }) => name.startsWith('Unsalted'))!;
    for (const name of ['One', 'Two']) {
      await saveCake(client, { ...newCake(crypto.randomUUID(), DEFAULT_SETTINGS), name, lines: [{ ingredientId: butter.id, amount: 100, unit: 'g' }] });
    }
    await page.goto('/cakes/new');
    await search(page).tap();
    await expect(options(page).first()).toContainText('Unsalted butter 250 g');
    // Enter with nothing typed picks nothing.
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(0);
    await search(page).tap();
    await options(page).first().tap();
    await expect(amountOf(page, 'Unsalted butter 250 g')).toBeFocused();
    await page.keyboard.type('125');
    await page.keyboard.press('Enter');
    await expect(options(page).filter({ hasText: 'Unsalted' })).toHaveCount(0);
    // The arrow keys choose, and Escape closes.
    await page.keyboard.type('cr');
    await page.keyboard.press('ArrowDown');
    await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(options(page)).toHaveCount(0);
  });

  test('saved without a connection to the database, it saves itself once that is back', async ({ her: { page, client } }) => {
    await openEdit(page, client);
    await nameField(page).fill('By itself');
    await cutOff(page);
    await save(page).tap();
    await expect(button(page, 'Try again')).toBeVisible();
    await reconnect(page);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(h1(page, 'By itself')).toBeVisible({ timeout: 20_000 });
    expect(await stored(client, 'By itself')).toMatchObject({ version: 2 });
  });
});
