// What she can do with a cake: scale it, duplicate it, delete it, and bring it back.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { eur } from '../../src/domain/format';
import { onDevice } from './device';
import { expect, seed, test } from './session';

const CAKE = 'Basque cheesecake';
const SCALED = 'Basque cheesecake (22 cm)';
const CHEESE = 'Cream cheese Philadelphia 300 g';
const SAVE = '**/rest/v1/rpc/save_cake';

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const row = (page: Page, name = CAKE) => main(page).getByRole('link').filter({ hasText: name });
const dialog = (page: Page) => page.getByRole('dialog');
const amounts = (page: Page) => dialog(page).getByRole('list', { name: 'Amounts' }).getByRole('listitem');
const tin = (page: Page) => page.getByLabel('New tin size');
const deletedRow = (page: Page, name: string) => main(page).getByRole('listitem').filter({ hasText: name });
/** A panel that has only just opened may ignore a tap meant for what was there before. */
const settle = (page: Page) => page.waitForTimeout(400);

const cakes = async (client: SupabaseClient) => (await loadWorkspace(client)).cakes;
const stored = async (client: SupabaseClient, name = CAKE) => (await cakes(client)).find((cake) => cake.name === name);
const amountsOf = async (client: SupabaseClient, name = CAKE) => (await stored(client, name))?.lines.map(({ amount }) => amount);

async function open(page: Page, client: SupabaseClient, change: object = {}) {
  await seed(client, 'sample');
  if (Object.keys(change).length > 0) expect((await client.from('cakes').update(change).eq('name', CAKE)).error).toBeNull();
  await page.goto('/');
  await row(page).click();
  await expect(h1(page, CAKE)).toBeVisible();
}

async function choose(page: Page, action: 'Scale' | 'Duplicate' | 'Delete') {
  await button(page, 'More actions').click();
  await settle(page);
  await dialog(page).getByRole('button', { name: new RegExp(`^${action}`) }).click();
  await settle(page);
}

/** Changes the recipe in the editor, and leaves it unsaved. */
async function leaveUnsaved(page: Page) {
  await page.getByRole('link', { name: 'Edit recipe' }).click();
  await page.getByLabel('Tin size').fill('26');
  await page.goBack();
  await expect(h1(page, CAKE)).toBeVisible();
}

async function checkPage(page: Page) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth,
    ...[...document.querySelectorAll('dialog[open] *')].flatMap((element) => (element.getBoundingClientRect().right > window.innerWidth + 1
      ? [element.className] : []))]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1] as number);
  expect(widths.slice(2)).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
}

test('every panel and page fits and passes the accessibility check', async ({ her: { page, client } }) => {
  await open(page, client);
  await button(page, 'More actions').click();
  await expect(dialog(page)).toBeVisible();
  await checkPage(page);
  await settle(page);
  await dialog(page).getByRole('button', { name: /^Scale/ }).click();
  await expect(tin(page)).toBeVisible();
  await tin(page).fill('22');
  await expect(amounts(page)).toHaveCount(5);
  await checkPage(page);
  await button(page, 'Close').click();
  // The panel takes its step out of the history, which would stop the next page from loading.
  await settle(page);
  await page.goto('/settings/deleted');
  await expect(main(page)).toContainText('Nothing was deleted in the last 30 days.');
  await checkPage(page);
  await client.from('cakes').update({ deleted_at: new Date().toISOString() }).eq('name', CAKE);
  await client.from('ingredients').update({ deleted_at: new Date().toISOString() }).like('name', 'P%');
  await page.reload();
  await expect(main(page).getByRole('listitem')).toHaveCount(2);
  await checkPage(page);
});

test('at twice the text size nothing is cut off', async ({ her: { page, client } }, info) => {
  test.skip(info.project.name !== 'phone', 'the same on every size');
  await page.setViewportSize({ width: 195, height: 422 });
  await open(page, client);
  await button(page, 'More actions').click();
  await expect(dialog(page)).toBeVisible();
  await checkPage(page);
  await settle(page);
  await dialog(page).getByRole('button', { name: /^Scale/ }).click();
  await settle(page);
  await dialog(page).getByRole('button', { name: '22 cm', exact: true }).click();
  await checkPage(page);
  await button(page, 'Close').click();
  await settle(page);
  for (const path of ['/settings', '/settings/deleted']) {
    await page.goto(path);
    await expect(main(page)).toContainText(path === '/settings' ? 'Your usual costs' : 'Nothing was deleted');
    await checkPage(page);
  }
});

test.describe('what she can do with a cake', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'the same on every size'));

  test('18 to 22 cm as a new cake: the preview is what is saved', async ({ her: { page, client } }) => {
    await open(page, client);
    await choose(page, 'Scale');
    await tin(page).fill('22');
    const shown = ['600 g → 896 g', '150 g → 224 g', '3 pc → 4,5 pc', '250 ml → 373 ml', '20 g → 30 g'];
    for (const [index, text] of shown.entries()) await expect(amounts(page).nth(index)).toContainText(text);
    await expect(amounts(page).first()).toContainText(CHEESE);

    // The cost and the price come from the amounts she sees.
    const { cakes: [cake], ingredients, settings } = await loadWorkspace(client);
    const lines = cake!.lines.map((line, index) => ({ ...line, amount: [896, 224, 4.5, 373, 30][index]! }));
    const cost = costCake({ ...cake!, lines }, (id) => ingredients.find((item) => item.id === id), settings);
    await expect(dialog(page)).toContainText(eur(cost.suggestedPrice));
    await expect(dialog(page)).toContainText(eur(cost.total));

    await button(page, 'Save as a new cake').tap();
    await expect(h1(page, SCALED)).toBeVisible();
    await expect(main(page)).toContainText('Cheesecake, 22 cm tin');
    await expect(page.getByLabel('What will you charge?')).toHaveValue(eur(cost.suggestedPrice).replace(/\s€/, ''));
    await expect.poll(() => amountsOf(client, SCALED)).toEqual([896, 224, 4.5, 373, 30]);
    expect(await stored(client, SCALED)).toMatchObject({ tinCm: 22, onMenu: false, weightLabel: '', type: 'cheesecake' });
    // The first one is as it was, and Back goes there.
    expect(await stored(client)).toMatchObject({ tinCm: 18, onMenu: true });
    expect(await amountsOf(client)).toEqual([600, 150, 3, 250, 20]);
    await page.goBack();
    await expect(h1(page, CAKE)).toBeVisible();
  });

  test('changing this cake, and Undo brings back the exact old amounts', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const { data: line } = await client.from('cake_ingredients').select('cake_id, ingredient_id, amount, unit, position').eq('amount', 600).single();
    await client.from('cake_ingredients').delete().eq('amount', 600);
    expect((await client.from('cake_ingredients').insert({ ...line, amount: 149.38271604938272 })).error).toBeNull();
    await page.goto('/');
    await row(page).click();
    await choose(page, 'Scale');
    await dialog(page).getByRole('button', { name: '22 cm', exact: true }).tap();
    await button(page, 'Change this cake').tap();
    await expect(dialog(page)).toHaveCount(0);
    await expect(main(page)).toContainText('Cheesecake, 22 cm tin');
    await expect(page.getByText('Scaled to 22 cm')).toBeVisible();
    await expect.poll(() => amountsOf(client)).toEqual([223, 224, 4.5, 373, 30]);
    await button(page, 'Undo').tap();
    await expect(main(page)).toContainText('Cheesecake, 18 cm tin');
    await expect.poll(() => amountsOf(client)).toEqual([149.38271604938272, 150, 3, 250, 20]);
    expect(await cakes(client)).toHaveLength(1);
  });

  test('Undo doesn’t take back what another device changed since', async ({ her: { page, client } }) => {
    await open(page, client);
    await choose(page, 'Scale');
    await tin(page).fill('22');
    await button(page, 'Change this cake').tap();
    await expect.poll(async () => (await stored(client))?.tinCm).toBe(22);
    await client.from('cakes').update({ tin_cm: 24, name: 'Changed there' }).eq('name', CAKE);
    await button(page, 'Undo').tap();
    await expect(page.locator('[data-bar] [data-line]')).toContainText('Not saved');
    expect(await stored(client, 'Changed there')).toMatchObject({ tinCm: 24 });
  });

  test('without a tin size she multiplies', async ({ her: { page, client } }) => {
    await open(page, client, { tin_cm: null });
    await choose(page, 'Scale');
    await expect(tin(page)).toHaveCount(0);
    await page.getByLabel('Multiply every amount by').fill('21');
    await page.getByLabel('Multiply every amount by').blur();
    await expect(dialog(page)).toContainText('Enter a number from 0,1 to 20.');
    await page.getByLabel('Multiply every amount by').fill('1,5');
    await expect(amounts(page).first()).toContainText('600 g → 900 g');
    await button(page, 'Save as a new cake').tap();
    await expect(h1(page, 'Basque cheesecake (× 1,5)')).toBeVisible();
    await expect.poll(() => amountsOf(client, 'Basque cheesecake (× 1,5)')).toEqual([900, 225, 4.5, 375, 30]);
    expect((await stored(client, 'Basque cheesecake (× 1,5)'))?.tinCm).toBeNull();
  });

  test('a price of her own stays with this cake, and a new one starts with the suggested price', async ({ her: { page, client } }) => {
    await open(page, client, { my_price: 48 });
    await choose(page, 'Scale');
    await tin(page).fill('22');
    await expect(dialog(page)).toContainText(/48,00\s€/);
    await button(page, 'Change this cake').tap();
    await expect(page.getByLabel('What will you charge?')).toHaveValue('48,00');
    await expect.poll(async () => (await stored(client))?.tinCm).toBe(22);
    expect((await stored(client))?.myPrice).toBe(48);
    await choose(page, 'Scale');
    await tin(page).fill('18');
    await button(page, 'Save as a new cake').tap();
    await expect(h1(page, 'Basque cheesecake (18 cm)')).toBeVisible();
    await expect.poll(async () => (await stored(client, 'Basque cheesecake (18 cm)'))?.myPrice).toBeNull();
  });

  test('a size that is none is explained, and nothing is saved', async ({ her: { page, client } }) => {
    await open(page, client);
    await choose(page, 'Scale');
    await button(page, 'Save as a new cake').tap();
    await expect(dialog(page)).toContainText('Enter a size from 5 to 60 cm.');
    await expect(tin(page)).toBeFocused();
    await tin(page).fill('18');
    await button(page, 'Change this cake').tap();
    await expect(dialog(page)).toContainText('It’s 18 cm already. Enter another size.');
    for (const size of ['0', '4,9', '61', '999999', '22cm']) {
      await tin(page).fill(size);
      // As soon as she leaves the field, and without a price or amounts for it.
      await tin(page).blur();
      await expect(dialog(page)).toContainText('Enter a size from 5 to 60 cm.');
      await expect(dialog(page)).not.toContainText('→');
      await button(page, 'Save as a new cake').tap();
    }
    expect(await cakes(client)).toHaveLength(1);
  });

  test('an unfinished recipe comes first, and is offered', async ({ her: { page, client } }) => {
    await open(page, client);
    await leaveUnsaved(page);
    await choose(page, 'Scale');
    await expect(dialog(page)).toContainText('You have unsaved changes to this recipe.');
    await expect(button(page, 'Change this cake')).toHaveCount(0);
    await button(page, 'Finish the recipe').tap();
    await expect(h1(page, 'Edit recipe')).toBeVisible();
    await expect(page.getByLabel('Tin size')).toHaveValue('26');
  });

  test('a duplicate opens for editing, off the menu, and is stored only when she saves', async ({ her: { page, client } }) => {
    await open(page, client);
    await choose(page, 'Duplicate');
    await expect(h1(page, 'New cake')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue(`${CAKE} (copy)`);
    await page.waitForTimeout(300);
    expect(await cakes(client)).toHaveLength(1);
    await button(page, 'Save').tap();
    await expect(h1(page, `${CAKE} (copy)`)).toBeVisible();
    await expect.poll(() => amountsOf(client, `${CAKE} (copy)`)).toEqual([600, 150, 3, 250, 20]);
    expect((await stored(client, `${CAKE} (copy)`))?.onMenu).toBe(false);
  });

  test('deleting asks nothing, and Undo brings it back', async ({ her: { page, client } }) => {
    await open(page, client);
    await choose(page, 'Delete');
    await expect(h1(page, 'Cakes')).toBeVisible();
    await expect(page.getByText(`${CAKE} deleted`)).toBeVisible();
    await expect(row(page)).toHaveCount(0);
    await expect.poll(() => cakes(client)).toEqual([]);
    await button(page, 'Undo').tap();
    await expect(row(page)).toBeVisible();
    await expect.poll(() => amountsOf(client)).toEqual([600, 150, 3, 250, 20]);
  });

  test('back never leads to a cake she deleted, and "isn’t here any more" never flashes by', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/pantry');
    await page.getByRole('link', { name: 'Cakes' }).click();
    await row(page).click();
    await page.evaluate(() => {
      const seen = window as unknown as { flashed?: boolean };
      new MutationObserver(() => { if (document.body.textContent?.includes('isn’t here any more')) seen.flashed = true; })
        .observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await choose(page, 'Delete');
    await expect(h1(page, 'Cakes')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { flashed?: boolean }).flashed)).toBeUndefined();
    await page.goBack();
    await expect(h1(page, 'Pantry')).toBeVisible();
  });

  test('Android’s back button closes the panel first', async ({ her: { page, client } }) => {
    await open(page, client);
    await button(page, 'More actions').tap();
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await expect(h1(page, CAKE)).toBeVisible();
    await choose(page, 'Scale');
    await expect(tin(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await expect(h1(page, CAKE)).toBeVisible();
    await page.goBack();
    await expect(h1(page, 'Cakes')).toBeVisible();
  });

  test('an unfinished recipe goes with the cake, and comes back with Undo', async ({ her: { page, client } }) => {
    await open(page, client);
    await leaveUnsaved(page);
    await choose(page, 'Delete');
    await expect.poll(() => cakes(client)).toEqual([]);
    await expect.poll(async () => (await onDevice(page)).includes('"tinCm":26')).toBe(false);
    await button(page, 'Undo').tap();
    await expect(row(page)).toContainText('Unsaved changes');
    await row(page).tap();
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await button(page, 'Continue').tap();
    await expect(page.getByLabel('Tin size')).toHaveValue('26');
    // Nobody else changed the cake, so saving it asks nothing.
    await button(page, 'Save').tap();
    await expect(main(page)).toContainText('Cheesecake, 26 cm tin');
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(async () => (await stored(client))?.tinCm).toBe(26);
  });

  test('Undo after another device changed the recipe: saving her unfinished one asks which is right', async ({ her: { page, client } }) => {
    await open(page, client);
    await leaveUnsaved(page);
    // Not known here.
    await saveCake(client, { ...(await stored(client))!, labourHours: 7 });
    await choose(page, 'Delete');
    await expect.poll(() => cakes(client)).toEqual([]);
    await expect.poll(async () => (await onDevice(page)).includes('"tinCm":26')).toBe(false);
    await button(page, 'Undo').tap();
    await expect.poll(async () => (await stored(client))?.labourHours).toBe(7);
    await expect(row(page)).toContainText('Unsaved changes');
    await row(page).tap();
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await button(page, 'Continue').tap();
    await expect(page.getByLabel('Tin size')).toHaveValue('26');
    await button(page, 'Save').tap();
    await expect(dialog(page)).toContainText('another device');
    expect(await stored(client)).toMatchObject({ labourHours: 7, tinCm: 18 });
  });

  test('when deleting is refused, the cake and the unfinished recipe are still there', async ({ her: { page, client } }) => {
    await open(page, client);
    await leaveUnsaved(page);
    await page.route('**/rest/v1/cakes*', (route) => (route.request().method() === 'PATCH'
      ? route.fulfill({ status: 403, json: { code: '42501', message: 'no' } }) : route.continue()));
    await choose(page, 'Delete');
    // What is on the screen: not a message that it was deleted.
    await expect(page.getByText(`Couldn’t delete ${CAKE}.`)).toBeVisible();
    await expect(page.getByText(`${CAKE} deleted`)).toHaveCount(0, { timeout: 1000 });
    await expect(button(page, 'Undo')).toHaveCount(0);
    const covered = await page.getByText(`Couldn’t delete ${CAKE}.`).evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const front = document.elementFromPoint(left + width / 2, top + height / 2);
      return front !== element && !element.contains(front);
    });
    expect(covered).toBe(false);
    await expect(row(page)).toContainText('Unsaved changes');
  });

  test('recently deleted: the newest first, and each comes back', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    await client.from('ingredients').update({ deleted_at: ago(3) }).like('name', 'Pistachio%');
    await client.from('ingredients').update({ deleted_at: ago(31) }).like('name', 'Flour%');
    await client.from('cakes').insert({ name: 'Old cake', type: 'cake', box: 0, energy: 0, delivery: 0, labour_hours: 1, markup: 0, deleted_at: ago(31) });
    await page.goto('/');
    await row(page).click();
    await choose(page, 'Delete');
    await button(page, 'Settings').tap();
    await page.getByRole('link', { name: /^Recently deleted/ }).tap();
    await expect(main(page).getByRole('listitem')).toHaveCount(2);
    await expect(main(page).getByRole('listitem').nth(0)).toContainText(/Basque cheesecake.*Deleted today/);
    await expect(main(page).getByRole('listitem').nth(1)).toContainText(/Pistachio paste.*Deleted 3 days ago/);

    await deletedRow(page, CAKE).getByRole('button', { name: /^Restore/ }).tap();
    await expect(deletedRow(page, CAKE)).toHaveCount(0);
    await expect(page.getByText(`${CAKE} restored`)).toBeVisible();
    await expect.poll(() => amountsOf(client)).toEqual([600, 150, 3, 250, 20]);
    await deletedRow(page, 'Pistachio').getByRole('button', { name: /^Restore/ }).tap();
    await expect(main(page)).toContainText('Nothing was deleted in the last 30 days.');

    // Back in the search of a recipe.
    await page.getByRole('link', { name: 'Cakes' }).tap();
    await row(page).tap();
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    await page.getByRole('combobox').fill('pist');
    await expect(page.getByRole('option', { name: /Pistachio paste/ })).toBeVisible();
  });

  test('what is deleted elsewhere can’t be listed without a connection, and says so', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await client.from('ingredients').update({ deleted_at: new Date().toISOString() }).like('name', 'Pistachio%');
    await page.goto('/settings');
    await page.route('**/rest/v1/cakes*deleted_at=gte*', (route) => route.abort());
    await page.getByRole('link', { name: /^Recently deleted/ }).tap();
    await expect(deletedRow(page, 'Pistachio')).toBeVisible({ timeout: 15_000 });
    await expect(main(page)).toContainText('Couldn’t load your deleted cakes.', { timeout: 15_000 });
    await page.unrouteAll();
    await client.from('cakes').update({ deleted_at: new Date().toISOString() }).eq('name', CAKE);
    await button(page, 'Try again').tap();
    await expect(deletedRow(page, CAKE)).toBeVisible();
  });

  test('without a connection she can look, but not begin', async ({ her: { page, client }, context }) => {
    await open(page, client);
    await context.setOffline(true);
    await button(page, 'More actions').tap();
    await expect(dialog(page)).toContainText('You’re offline. You can do this when you’re back online.');
    for (const name of [/^Scale/, /^Duplicate/, /^Delete/]) await expect(dialog(page).getByRole('button', { name })).toBeDisabled();
    await context.setOffline(false);
    await expect(dialog(page).getByRole('button', { name: /^Delete/ })).toBeEnabled();
  });

  test('a new cake that is refused: she stays where she was, with the reason, and can try again', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.route(SAVE, (route) => route.fulfill({ status: 403, json: { code: '42501', message: 'no' } }));
    await choose(page, 'Scale');
    await tin(page).fill('22');
    await button(page, 'Save as a new cake').tap();
    await expect(dialog(page).getByRole('alert')).toContainText(`Couldn’t save ${SCALED}. Nothing was changed.`);
    await expect(h1(page, CAKE)).toHaveCount(1);
    await expect(page.locator('[data-line]')).toHaveCount(0);
    await page.unroute(SAVE);
    await button(page, 'Try again').tap();
    await expect(h1(page, SCALED)).toBeVisible();
    await expect.poll(() => amountsOf(client, SCALED)).toEqual([896, 224, 4.5, 373, 30]);
    expect(await cakes(client)).toHaveLength(2);
  });

  test('a refused new cake that she gives up leaves nothing behind', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.route(SAVE, (route) => route.fulfill({ status: 403, json: { code: '42501', message: 'no' } }));
    await choose(page, 'Scale');
    await tin(page).fill('22');
    await button(page, 'Save as a new cake').tap();
    await expect(dialog(page).getByRole('alert')).toBeVisible();
    await button(page, 'Close').tap();
    await settle(page);
    await expect(page.locator('[data-line]')).toHaveCount(0);
    await page.goBack();
    await expect(main(page).getByRole('listitem')).toHaveCount(1);
    await page.reload();
    await expect(row(page)).toBeVisible();
    await expect(main(page).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('without an answer she goes on after five seconds, and is told if it is refused after all', async ({ her: { page, client } }) => {
    await open(page, client);
    let answer = () => {};
    const held = new Promise<void>((done) => { answer = done; });
    await page.route(SAVE, async (route) => { await held; await route.fulfill({ status: 403, json: { code: '42501', message: 'no' } }); });
    await choose(page, 'Scale');
    await tin(page).fill('22');
    const started = Date.now();
    await button(page, 'Save as a new cake').tap();
    await expect(h1(page, SCALED)).toBeVisible({ timeout: 9000 });
    expect(Date.now() - started).toBeLessThan(8000);
    answer();
    // Never a page for a cake that isn't there.
    await expect(h1(page, CAKE)).toBeVisible();
    await expect(page.locator('[data-bar] [data-line]')).toContainText('Not saved');
    expect(await cakes(client)).toHaveLength(1);
  });

  test('without an answer the new cake is kept, and shown', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.route(SAVE, (route) => route.abort());
    await choose(page, 'Scale');
    await tin(page).fill('22');
    await button(page, 'Save as a new cake').tap();
    await expect(h1(page, SCALED)).toBeVisible();
    await page.unroute(SAVE);
    await expect.poll(() => amountsOf(client, SCALED), { timeout: 25_000 }).toEqual([896, 224, 4.5, 373, 30]);
  });

  test('the price is quiet until something changes, and then large', async ({ her: { page, client } }) => {
    await open(page, client);
    await choose(page, 'Scale');
    const size = (text: RegExp) => dialog(page).locator('[data-suggested]').filter({ hasText: text })
      .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    expect(await size(/64,89/)).toBeLessThanOrEqual(17);
    const before = (await amounts(page).first().boundingBox())!.y;
    await dialog(page).getByRole('button', { name: '22 cm', exact: true }).tap();
    expect(await size(/71,41/)).toBeGreaterThanOrEqual(26);
    // Nothing below moves.
    expect((await amounts(page).first().boundingBox())!.y).toBe(before);
  });

  test('a small phone shows both buttons side by side, and four amounts', async ({ her: { page, client } }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await open(page, client);
    await choose(page, 'Scale');
    await dialog(page).getByRole('button', { name: '22 cm', exact: true }).tap();
    const [change, save] = await Promise.all(['Change this cake', 'Save as a new cake'].map(async (name) => (await button(page, name).boundingBox())!));
    expect(change!.y).toBe(save!.y);
    await expect(dialog(page).getByText('New cake:')).toBeHidden();
    const line = await dialog(page).locator('[data-actions]').evaluate((element) => element.getBoundingClientRect().top);
    const seen = await amounts(page).evaluateAll((rows, end) => rows.filter((row) => row.getBoundingClientRect().bottom <= end + 1).length, line);
    expect(seen).toBeGreaterThanOrEqual(4);
    await checkPage(page);
  });

  test('a refused scaling is told, and the old amounts are back', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.route(SAVE, (route) => route.fulfill({ status: 403, json: { code: '42501', message: 'no' } }));
    await choose(page, 'Scale');
    await tin(page).fill('22');
    await button(page, 'Change this cake').tap();
    await expect(page.locator('[data-bar] [data-line]')).toContainText('Not saved');
    await expect(main(page)).toContainText('18 cm tin');
    await expect(page.getByText('Scaled to 22 cm')).toHaveCount(0);
  });
});
