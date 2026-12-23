// Fofa on a computer and a tablet. Runs only at the size of the project "computer", 1280×800, and
// changes that where a narrower one differs.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cutOff, reconnect } from './device';
import { imitateSafari, keyboard } from './safari';
import { arrived, expect, seed, test } from './session';
import { addCakes, button as press, idOf, isNew, priceOf, ready, release, test as onSite, visit } from './site';

const CAKE = 'Basque cheesecake';
const OTHER = 'Lemon cake';
const LONG = 'Three-layer chocolate raspberry celebration cake with hazelnut praline and Schwarzwälderkirschtorten cream';

/** The list and the cake, wherever they stand. */
const list = (page: Page) => page.locator('[data-list]');
const side = (page: Page) => page.locator('[data-open]');
const row = (page: Page, name = CAKE) => list(page).getByRole('listitem').getByRole('link').filter({ hasText: name });
const marked = (page: Page) => list(page).locator('[aria-current]');
const name = (page: Page, text = CAKE) => page.getByRole('heading', { level: 1, name: text, exact: true });
const button = (page: Page, text: string | RegExp) => page.getByRole('button', { name: text, exact: true });
const price = (page: Page) => page.getByLabel('What will you charge?');
const keeps = (page: Page) => page.getByRole('region', { name: 'What you keep' });
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const choose = (page: Page) => page.getByText('Choose a cake to see its price.');
const undo = (page: Page) => button(page, 'Undo');
const box = async (place: Locator) => (await place.boundingBox())!;

const many = (count: number) => Array.from({ length: count }, (_, index) => `Cake number ${index + 1}`);
async function addIngredients(client: SupabaseClient, count: number) {
  const { error } = await client.from('ingredients').insert(Array.from({ length: count }, (_, index) => ({
    name: index === 3 ? 'Extra fine organic almond flour from the Algarve, blanched and stoneground' : `Ingredient ${index + 1}`,
    price: 1 + index, amount: 500, unit: 'g', note: index % 3 ? 'Continente' : '', checked_on: '2026-12-01',
  })));
  if (error) throw error;
}

/** Counts the cakes that are sent to the database. */
function countSaves(page: Page) {
  const count = { saves: 0 };
  page.on('request', (request) => { if (request.url().includes('save_cake') && request.method() === 'POST') count.saves += 1; });
  return count;
}

/** Counts how often a screen moves. Before the page is loaded. */
const countMoves = (page: Page) => page.addInitScript(() => {
  const real = document.startViewTransition?.bind(document);
  (window as unknown as { moves: number }).moves = 0;
  document.startViewTransition = ((change: () => void) => {
    (window as unknown as { moves: number }).moves += 1;
    return real(change);
  }) as typeof document.startViewTransition;
});
const moves = (page: Page) => page.evaluate(() => (window as unknown as { moves: number }).moves);

/** Two elements with one name would stop every movement between screens. */
async function namesAreUnique(page: Page) {
  const names = await page.evaluate(() => [...document.querySelectorAll('*')].filter((element) => element.getClientRects().length > 0)
    .map((element) => getComputedStyle(element).viewTransitionName).filter((one) => one && one !== 'none'));
  expect(names.filter((one, index) => names.indexOf(one) !== index)).toEqual([]);
}

/** Nothing sticks out sideways, no line is hard to follow, and axe finds nothing. */
async function checkPage(page: Page) {
  await arrived(page);
  const found = await page.evaluate(() => {
    const said: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) said.push('the page scrolls sideways');
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      const style = getComputedStyle(element);
      if (element.scrollWidth > element.clientWidth + 1 && ['auto', 'scroll'].includes(style.overflowX)) said.push(`scrolls sideways: ${element.className}`);
      const { left, right, width } = element.getBoundingClientRect();
      if (width > 1 && style.visibility !== 'hidden' && element.childElementCount === 0 && (left < -0.5 || right > window.innerWidth + 0.5)) said.push(`outside: ${element.textContent}`);
    }
    // How many letters stand in one line, by the places of the letters.
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const lines = new Map<Element, Map<number, number>>();
    for (let text = texts.nextNode() as Text | null; text; text = texts.nextNode() as Text | null) {
      if (!text.data.trim() || text.parentElement!.closest('script, style, [hidden]')) continue;
      let block = text.parentElement!;
      while (getComputedStyle(block).display.startsWith('inline') && block.parentElement) block = block.parentElement;
      const range = document.createRange();
      for (let at = 0; at < text.data.length; at += 1) {
        range.setStart(text, at);
        range.setEnd(text, at + 1);
        const place = range.getBoundingClientRect();
        if (place.width === 0) continue;
        const counts = lines.get(block) ?? new Map<number, number>();
        const line = Math.round(place.bottom / 8);
        counts.set(line, (counts.get(line) ?? 0) + 1);
        lines.set(block, counts);
      }
    }
    for (const [block, counts] of lines) if (Math.max(...counts.values()) > 75) said.push(`a long line: ${block.textContent}`);
    return said;
  });
  expect(found).toEqual([]);
  await namesAreUnique(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
}

async function open(page: Page, client: SupabaseClient) {
  await seed(client, 'sample');
  await addCakes(client, [OTHER, 'Tiramisu', 'Carrot cake']);
  await page.goto('/');
  await expect(row(page)).toBeVisible();
}

test.describe('the list beside the cake', () => {
  test('nothing is chosen at first, and choosing changes only the right side', async ({ her: { page, client } }) => {
    await countMoves(page);
    await seed(client, 'sample');
    await addCakes(client, many(40));
    await page.goto('/');
    await expect(choose(page)).toBeVisible();
    await expect(marked(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(['Cakes']);
    await expect(nav(page).getByRole('link')).toHaveCount(3);
    expect(await box(nav(page))).toMatchObject({ x: 0, y: 0, width: 200 });

    const at = async (what: string) => (await box(row(page, what))).y;
    await row(page, 'Cake number 25').scrollIntoViewIfNeeded();
    const before = await at('Cake number 25');
    await row(page, 'Cake number 25').click();
    await expect(name(page, 'Cake number 25')).toBeVisible();
    await expect(page).toHaveURL(/\/cakes\/[\w-]+$/);
    await expect(price(page)).toHaveValue('54,00');
    await expect(choose(page)).toHaveCount(0);
    await expect(marked(page)).toContainText('Cake number 25');
    expect(await at('Cake number 25')).toBe(before);

    await row(page, 'Cake number 24').click();
    await expect(name(page, 'Cake number 24')).toBeVisible();
    await expect(price(page)).toHaveValue('53,00');
    await expect(marked(page)).toHaveCount(1);
    await expect(marked(page)).toContainText('Cake number 24');
    expect(await at('Cake number 25')).toBe(before);
    expect(await moves(page)).toBe(0);
    await namesAreUnique(page);

    // Side by side: the navigation, the list, the cake.
    const [first, second, third] = [await box(nav(page)), await box(list(page)), await box(side(page))];
    expect(second.x).toBeCloseTo(first.x + first.width, 0);
    expect(third.x).toBeCloseTo(second.x + second.width, 0);
    expect(third.x + third.width).toBeCloseTo(1280, 0);
  });

  test('the filter and the search stay, also after the recipe and a reload', async ({ her: { page, client } }) => {
    await open(page, client);
    await addCakes(client, ['Lemon pie', 'Lemon tart', 'Plum cake', 'Apple cake', 'Honey cake']);
    await page.reload();
    await list(page).getByRole('button', { name: 'Cakes', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Find a cake' }).fill('lemon');
    await expect(list(page).getByRole('listitem')).toHaveCount(3);
    await row(page, 'Lemon pie').click();
    await expect(name(page, 'Lemon pie')).toBeVisible();
    const still = async () => {
      await expect(list(page).getByRole('listitem')).toHaveCount(3);
      await expect(page.getByRole('searchbox', { name: 'Find a cake' })).toHaveValue('lemon');
      await expect(list(page).getByRole('button', { name: 'Cakes', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(marked(page)).toContainText('Lemon pie');
    };
    await still();
    await page.getByRole('link', { name: 'Edit recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Edit recipe' })).toBeVisible();
    await expect(list(page)).toHaveCount(0);
    await button(page, 'Cancel').click();
    await still();
    await page.reload();
    await still();
  });

  test('the address stays the truth: opened directly, reloaded, back and forward', async ({ her: { page, client } }) => {
    await open(page, client);
    await addCakes(client, many(40), { position: 99 });
    const [first, last] = [await idOf(client), await idOf(client, 'Cake number 38')];
    await page.goto(`/cakes/${last}`);
    await expect(name(page, 'Cake number 38')).toBeVisible();
    await expect(marked(page)).toBeInViewport({ ratio: 0.9 });
    await page.reload();
    await expect(name(page, 'Cake number 38')).toBeVisible();
    await expect(marked(page)).toBeInViewport({ ratio: 0.9 });

    await page.goto('/');
    await row(page).click();
    await row(page, OTHER).click();
    await expect(name(page, OTHER)).toBeVisible();
    await page.goBack();
    await expect(name(page)).toBeVisible();
    await expect(page).toHaveURL(`/cakes/${first}`);
    await expect(marked(page)).toContainText(CAKE);
    await page.goBack();
    await expect(choose(page)).toBeVisible();
    await expect(page).toHaveURL('/');
    await page.goForward();
    await expect(name(page)).toBeVisible();
    await page.goForward();
    await expect(name(page, OTHER)).toBeVisible();
    // The navigation leads back to the list alone.
    await nav(page).getByRole('link', { name: 'Cakes' }).click();
    await expect(choose(page)).toBeVisible();

    await page.goto(`/cakes/${crypto.randomUUID()}`);
    await expect(side(page).getByText('This cake isn’t here any more.')).toBeVisible();
    await expect(side(page).locator('button, a')).toHaveCount(0);
    await expect(row(page)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(['Cakes']);
    await checkPage(page);
  });

  test('once she looks for nothing any more, the open cake is in sight again, once', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCakes(client, many(40));
    await addCakes(client, ['Pudim'], { type: 'dessert', position: 0 });
    await page.goto(`/cakes/${await idOf(client, 'Cake number 33')}`);
    await expect(marked(page)).toBeInViewport({ ratio: 0.9 });
    const search = page.getByRole('searchbox', { name: 'Find a cake' });
    const top = () => list(page).evaluate((element) => { element.scrollTo(0, 0); });
    for (const [narrow, whole] of [
      [() => search.fill('pudim'), () => button(page, 'Clear search').click()],
      [() => button(page, 'Desserts').click(), () => button(page, 'All').click()],
    ] as const) {
      await top();
      await narrow();
      await expect(marked(page)).toHaveCount(0);
      await whole();
      await expect(marked(page)).toBeInViewport({ ratio: 0.9 });
      // Then she scrolls as she likes.
      await top();
      await page.waitForTimeout(200);
      await expect(marked(page)).not.toBeInViewport();
    }
  });

  test('she finds the list where she left it, after the pantry too', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCakes(client, many(40));
    await page.goto('/');
    await row(page, 'Cake number 30').scrollIntoViewIfNeeded();
    const { y } = await box(row(page, 'Cake number 30'));
    await nav(page).getByRole('link', { name: 'Pantry' }).click();
    await expect(name(page, 'Pantry')).toBeVisible();
    await nav(page).getByRole('link', { name: 'Cakes' }).click();
    await expect(row(page, 'Cake number 30')).toBeInViewport();
    expect((await box(row(page, 'Cake number 30'))).y).toBeCloseTo(y, 0);
    // A second time, but no double tap: to the top, as everywhere.
    await page.waitForTimeout(400);
    await nav(page).getByRole('link', { name: 'Cakes' }).click();
    await expect(row(page)).toBeInViewport();
  });

  test('every filter is in sight, and the open cake stays marked under the pointer', async ({ her: { page, client } }) => {
    await open(page, client);
    await addCakes(client, ['Pudim'], { type: 'dessert' });
    for (const width of [1024, 1280, 1600]) {
      await page.setViewportSize({ width, height: 800 });
      await page.reload();
      const filters = page.getByRole('group', { name: 'Show' }).getByRole('button');
      await expect(filters).toHaveText(['All', 'Cheesecakes', 'Cakes', 'Desserts']);
      const places = await Promise.all([0, 1, 2, 3].map((index) => box(filters.nth(index))));
      const { x, width: room } = await box(list(page));
      expect(places[3]!.x + places[3]!.width).toBeLessThanOrEqual(x + room - 12);
      expect(new Set(places.map(({ y }) => y)).size).toBe(1);
      for (const index of [1, 2, 3]) expect(places[index]!.x - places[index - 1]!.x - places[index - 1]!.width).toBeGreaterThanOrEqual(8);
    }
    await row(page).click();
    await expect(name(page)).toBeVisible();
    const card = marked(page).locator('..');
    for (const pointer of ['on it', 'away']) {
      if (pointer === 'away') await page.mouse.move(5, 700);
      await arrived(page);
      expect(await card.evaluate((element) => getComputedStyle(element).boxShadow), pointer).toContain('rgb(58, 15, 34) 0px 0px 0px 2px');
    }
  });

  test('without any cake there is one page, and it says how to begin', async ({ her: { page } }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'No cakes yet' })).toBeVisible();
    await expect(choose(page)).toHaveCount(0);
    await checkPage(page);
  });
});

test.describe('her price', () => {
  for (const [how, leave] of [
    ['another cake', (page: Page) => row(page, OTHER).click()],
    ['another cake by keyboard', async (page: Page) => { await row(page, OTHER).focus(); await page.keyboard.press('Enter'); }],
    ['Back', async (page: Page) => { await page.goBack(); }],
  ] as const) {
    test(`half typed, then ${how}: saved exactly once, with Undo`, async ({ her: { page, client } }) => {
      await open(page, client);
      if (how === 'Back') await row(page, OTHER).click();
      const sent = countSaves(page);
      await row(page).click();
      await price(page).fill('70');
      await leave(page);
      await expect(name(page, OTHER)).toBeVisible();
      await expect(page.getByRole('status').getByText(`${CAKE}: price saved`)).toBeVisible();
      await expect(row(page)).toContainText('70,00 €');
      await expect(row(page, OTHER)).toContainText('30,00 €');
      await expect(price(page)).toHaveValue('30,00');
      await expect.poll(() => priceOf(client)).toBe(70);
      await page.waitForTimeout(500);
      expect(sent.saves).toBe(1);

      await undo(page).click();
      await expect(row(page)).toContainText('64,89 €');
      await expect(name(page, OTHER)).toBeVisible();
      await expect.poll(() => priceOf(client)).toBe(null);
      expect(sent.saves).toBe(2);
      expect(await priceOf(client, OTHER)).toBe(30);
    });
  }

  test('the list follows it, and never shows it half typed', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page).click();
    await price(page).fill('7');
    await expect(row(page)).toContainText('64,89 €');
    await price(page).fill('72');
    await expect(keeps(page)).toContainText('31,45 €');
    await price(page).press('Enter');
    await expect(row(page)).toContainText('72,00 €');
    await expect(row(page)).toContainText('You keep 31,45 €');
  });

  test('something that is no price stays with its cake, and is never sent', async ({ her: { page, client } }) => {
    await open(page, client);
    const sent = countSaves(page);
    await row(page).click();
    await price(page).fill('0');
    await row(page, OTHER).click();
    await expect(name(page, OTHER)).toBeVisible();
    await expect(price(page)).toHaveValue('30,00');
    await page.waitForTimeout(400);
    expect(sent.saves).toBe(0);
  });

  test('without a connection it is kept, and sent later', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page).click();
    await price(page).fill('71');
    await cutOff(page);
    await row(page, OTHER).click();
    await expect(row(page)).toContainText('71,00 €');
    await expect(name(page, OTHER)).toBeVisible();
    await reconnect(page);
    await expect.poll(() => priceOf(client), { timeout: 20_000 }).toBe(71);
    await expect(row(page)).toContainText('71,00 €');
  });
});

test.describe('the window gets narrower or wider', () => {
  const NARROW = { width: 800, height: 800 };
  const WIDE = { width: 1280, height: 800 };

  test('a half-typed price stays, with the cursor in it, and is sent once', async ({ her: { page, client } }) => {
    await open(page, client);
    const sent = countSaves(page);
    await row(page).click();
    await price(page).fill('7');
    await page.setViewportSize(NARROW);
    await expect(list(page)).toHaveCount(0);
    await expect(price(page)).toHaveValue('7');
    await expect(price(page)).toBeFocused();
    await page.keyboard.type('3');
    await page.setViewportSize(WIDE);
    await expect(row(page)).toBeVisible();
    await expect(price(page)).toHaveValue('73');
    await expect(price(page)).toBeFocused();
    expect(sent.saves).toBe(0);
    await page.keyboard.press('Enter');
    await expect(row(page)).toContainText('73,00 €');
    await expect.poll(() => priceOf(client)).toBe(73);
    expect(sent.saves).toBe(1);
  });

  test('an open panel stays, with what is in it', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page).click();
    await button(page, 'More actions').click();
    await page.getByRole('button', { name: /^Scale/ }).click();
    const panel = page.getByRole('dialog');
    const field = panel.getByRole('textbox').first();
    await field.fill('24');
    for (const size of [NARROW, WIDE]) {
      await page.setViewportSize(size);
      await expect(panel).toBeVisible();
      await expect(field).toHaveValue('24');
    }
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(row(page)).toBeVisible();
  });

  test('an unfinished recipe stays, also a cost she is typing', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.goto(`/cakes/${await idOf(client)}/edit`);
    await page.getByRole('textbox', { name: 'Cake', exact: true }).fill('Basque with figs');
    await page.getByLabel('Box').fill('2,');
    for (const size of [NARROW, WIDE]) {
      await page.setViewportSize(size);
      await expect(page.getByLabel('Box')).toBeVisible();
      await expect(page.getByLabel('Box')).toHaveValue('2,');
      await expect(page.getByLabel('Box')).toBeFocused();
      await expect(page.getByRole('textbox', { name: 'Cake', exact: true })).toHaveValue('Basque with figs');
    }
  });

  test('the list stays where it is, and so does what she looks for', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCakes(client, many(40));
    await page.goto('/');
    await row(page, 'Cake number 20').scrollIntoViewIfNeeded();
    await page.setViewportSize(NARROW);
    await expect(row(page, 'Cake number 20')).toBeInViewport();
    await page.setViewportSize(WIDE);
    await expect(row(page, 'Cake number 20')).toBeInViewport();
    const search = page.getByRole('searchbox', { name: 'Find a cake' });
    await search.fill('number 3');
    await page.setViewportSize(NARROW);
    await expect(search).toHaveValue('number 3');
    await expect(search).toBeFocused();
    await expect(list(page).getByRole('listitem')).toHaveCount(13);
  });
});

test('deleting the open cake empties the right side, and Undo brings both back', async ({ her: { page, client } }) => {
  await open(page, client);
  const id = await idOf(client, OTHER);
  for (const direct of [false, true]) {
    if (direct) await page.goto(`/cakes/${id}`);
    else await row(page, OTHER).click();
    await expect(name(page, OTHER)).toBeVisible();
    await button(page, 'More actions').click();
    await page.getByRole('button', { name: /^Delete/ }).click();
    await expect(choose(page)).toBeVisible();
    await expect(row(page, OTHER)).toHaveCount(0);
    await expect(page).toHaveURL('/');
    await expect(page.getByText(`${OTHER} deleted`)).toBeVisible();
    // Not for a moment does it say that the cake isn't there.
    await page.evaluate(() => {
      const seen = window as unknown as { gone: boolean };
      seen.gone = false;
      new MutationObserver(() => { seen.gone ||= document.body.textContent!.includes('isn’t here any more'); }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await undo(page).click();
    await expect(row(page, OTHER)).toBeVisible();
    await expect(name(page, OTHER)).toBeVisible();
    await expect(marked(page)).toContainText(OTHER);
    await expect(page).toHaveURL(`/cakes/${id}`);
    expect(await page.evaluate(() => (window as unknown as { gone: boolean }).gone)).toBe(false);
    await expect.poll(async () => (await client.from('cakes').select('deleted_at').eq('id', id).single()).data!.deleted_at).toBe(null);
  }
  // She has gone on to another one meanwhile: that one stays.
  await button(page, 'More actions').click();
  await page.getByRole('button', { name: /^Delete/ }).click();
  await expect(choose(page)).toBeVisible();
  await row(page).click();
  await undo(page).click();
  await expect(row(page, OTHER)).toBeVisible();
  await expect(name(page)).toBeVisible();
});

test.describe('without a finger', () => {
  test('Enter opens a cake and Tab leads to its price', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page).focus();
    await page.keyboard.press('Enter');
    await expect(name(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(price(page)).toBeFocused();
    await page.keyboard.type('80');
    await page.keyboard.press('Escape');
    await expect(price(page)).toHaveValue('64,89');
    await price(page).fill('81');
    await page.keyboard.press('Enter');
    await expect(row(page)).toContainText('81,00 €');
    await button(page, 'More actions').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button(page, 'More actions')).toBeFocused();
    await expect(name(page)).toBeVisible();
  });

  test('Enter doesn’t take the focus back when she has gone on by herself', async ({ her: { page, client } }) => {
    await open(page, client);
    // Its page is still on its way.
    let go = () => {};
    const asked = new Promise<void>((resolve) => { go = resolve; });
    await page.route(/\/assets\/Cake-.*\.js/, async (route) => { await asked; await route.continue(); });
    await page.reload();
    await row(page).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/cakes\//);
    await page.keyboard.press('Tab');
    await expect(row(page, OTHER)).toBeFocused();
    go();
    await expect(price(page)).toBeVisible();
    await page.waitForTimeout(400);
    await expect(row(page, OTHER)).toBeFocused();
  });

  test('Up and Down move between the cards, and Escape leads from the cake back to its card', async ({ her: { page, client } }) => {
    await open(page, client);
    const cards = list(page).getByRole('listitem').getByRole('link');
    await cards.nth(0).focus();
    await page.keyboard.press('ArrowUp');
    await expect(cards.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(cards.nth(2)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(cards.nth(1)).toBeFocused();
    await expect(choose(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(side(page).locator('h1')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(marked(page)).toBeFocused();
    await expect(price(page)).toBeVisible();

    // First what she typed goes, or the panel, and only then she leaves.
    const before = await price(page).inputValue();
    await price(page).fill('99');
    await page.keyboard.press('Escape');
    await expect(price(page)).toHaveValue(before);
    await expect(price(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(marked(page)).toBeFocused();
    await button(page, 'More actions').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button(page, 'More actions')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(marked(page)).toBeFocused();
  });

  test('after deleting and after Undo the focus is where she goes on', async ({ her: { page, client } }) => {
    await open(page, client);
    const names = await list(page).getByRole('listitem').locator('[data-name]').allTextContents();
    const ring = () => page.evaluate(() => {
      const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!);
      return outlineStyle !== 'none' && parseFloat(outlineWidth) > 0;
    });
    const next = (text: string) => row(page, text);
    for (const at of [1, names.length - 1]) {
      await next(names[at]!).focus();
      await page.keyboard.press('Enter');
      await expect(name(page, names[at]!)).toBeFocused();
      await button(page, 'More actions').focus();
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: /^Delete/ }).focus();
      await page.keyboard.press('Enter');
      await expect(choose(page)).toBeVisible();
      // The one that takes its place, or the last there is.
      await expect(next(names[at + 1] ?? names[at - 1]!)).toBeFocused();
      expect(await ring()).toBe(true);
      await undo(page).focus();
      await page.keyboard.press('Enter');
      await expect(name(page, names[at]!)).toBeFocused();
    }
    // With a mouse nothing gets a ring.
    await next(names[1]!).click();
    await button(page, 'More actions').click();
    await page.getByRole('button', { name: /^Delete/ }).click();
    await expect(choose(page)).toBeVisible();
    await page.waitForTimeout(400);
    expect(await ring()).toBe(false);
    await undo(page).click();
    await expect(name(page, names[1]!)).toBeFocused();
    expect(await ring()).toBe(false);
  });

  test('the focus can be seen at every step, and the pointer shows what can be pressed', async ({ her: { page, client } }) => {
    await open(page, client);
    const id = await idOf(client);
    for (const path of ['/', `/cakes/${id}`, `/cakes/${id}/edit`, '/pantry', '/menu', '/settings']) {
      await page.goto(path);
      await expect(page.getByRole('main').first()).toBeVisible();
      await expect(page.locator('main button, main a[href], main input').first()).toBeVisible();
      await page.waitForTimeout(300);
      const problems: string[] = [];
      let steps = 0;
      for (; steps < 80; steps += 1) {
        await page.keyboard.press('Tab');
        const seen = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement | null;
          if (!element || element === document.body) return null;
          if (element.dataset.seenBefore) return null;
          element.dataset.seenBefore = 'yes';
          const says = `${element.tagName} ${element.getAttribute('aria-label') ?? element.textContent?.slice(0, 40)}`;
          const shows = (one: Element | null) => {
            if (!one) return false;
            const { outlineStyle, outlineWidth, borderTopColor, borderTopWidth } = getComputedStyle(one);
            return (outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2) || (borderTopColor === 'rgb(181, 23, 75)' && parseFloat(borderTopWidth) >= 1.5);
          };
          const ring = [element, element.parentElement, element.parentElement?.parentElement ?? null, element.nextElementSibling].some(shows);
          const { left, right, top, bottom } = element.getBoundingClientRect();
          const inside = left >= -1 && right <= innerWidth + 1 && bottom > 0 && top < innerHeight;
          const [x, y] = [(left + right) / 2, (Math.max(0, top) + Math.min(innerHeight, bottom)) / 2];
          const over = document.elementFromPoint(x, y);
          const free = over !== null && (element.contains(over) || over.contains(element) || Boolean(element.closest('label')?.contains(over)));
          const pointer = element.matches('button:not(:disabled), a[href]') ? getComputedStyle(element).cursor === 'pointer' : true;
          return { says, ring, inside, free, pointer };
        });
        if (!seen) break;
        if (!seen.ring || !seen.inside || !seen.free || !seen.pointer) problems.push(JSON.stringify(seen));
      }
      expect(problems, path).toEqual([]);
      expect(steps, path).toBeGreaterThan(5);
    }
  });
});

test.describe('messages', () => {
  test('stand on the cake’s side, over its drawing, and never over an answer', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const width of [1280, 1024, 1600]) {
      await page.setViewportSize({ width, height: 800 });
      await row(page).click();
      await price(page).fill(String(60 + width / 100));
      await price(page).press('Enter');
      await expect(undo(page)).toBeVisible();
      await arrived(page);
      const said = await box(undo(page).locator('..'));
      const right = await box(side(page));
      expect(said.x).toBeGreaterThanOrEqual(right.x);
      expect(said.x + said.width).toBeLessThanOrEqual((await box(button(page, 'More actions'))).x);
      expect(said.y + said.height).toBeLessThanOrEqual(64);
      await row(page, OTHER).click();
      await arrived(page);
      expect((await box(undo(page).locator('..'))).x).toBeGreaterThanOrEqual(right.x);
      await nav(page).getByRole('link', { name: 'Cakes' }).click();
      await expect(choose(page)).toBeVisible();
      await arrived(page);
      const below = await box(undo(page).locator('..'));
      expect(below.x).toBeGreaterThanOrEqual(right.x);
      const text = await box(choose(page));
      expect(below.y).toBeGreaterThan(text.y + text.height);
      await page.getByRole('status').filter({ has: undo(page) }).locator('button').click();
    }
  });

  test('a long name in the bar waits under them', async ({ her: { page, client } }) => {
    await open(page, client);
    await addCakes(client, [LONG]);
    await page.reload();
    await page.setViewportSize({ width: 1024, height: 600 });
    await row(page, LONG).click();
    await page.evaluate(() => window.scrollTo(0, 9999));
    const small = side(page).locator('[data-bar] [data-title]');
    await expect(small).toBeVisible();
    await price(page).fill('77');
    await price(page).press('Enter');
    await expect(undo(page)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 9999));
    await expect(small).toBeHidden();
  });

  test('about the connection: beside the list, and in the bar of a cake', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page).click();
    await expect(price(page)).toBeVisible();
    await nav(page).getByRole('link', { name: 'Cakes' }).click();
    await page.context().setOffline(true);
    const line = page.getByText('You’re offline. You can look things up.');
    await expect(line).toBeVisible();
    const [said, left] = [await box(line), await box(list(page))];
    expect(said.x).toBeGreaterThanOrEqual(left.x + left.width);
    await row(page).click();
    await expect(side(page).locator('[data-line]')).toHaveText('You’re offline');
    await side(page).locator('[data-line]').click();
    await expect(page.getByRole('dialog', { name: 'You’re offline' })).toBeVisible();
    await page.keyboard.press('Escape');
    await checkPage(page);
    await page.context().setOffline(false);
  });
});

test.describe('the cake’s page', () => {
  const inSight = async (page: Page, part: Locator) => expect(part).toBeInViewport({ ratio: 1 });

  test('question, answer and buttons are on the first screen, close together', async ({ her: { page, client } }) => {
    await open(page, client);
    await row(page).click();
    for (const [width, height] of [[1280, 800], [1920, 1080], [1024, 768]] as const) {
      await page.setViewportSize({ width, height });
      await expect(price(page)).toBeVisible();
      const buttons = [page.getByRole('link', { name: 'Edit recipe' }), button(page, 'Ticket')];
      for (const part of [price(page), keeps(page), ...buttons]) await inSight(page, part);
      const [card, answer, costs, edit] = [await box(name(page).locator('xpath=ancestor::section')), await box(keeps(page)),
        await box(page.getByRole('region', { name: 'What it costs you' })), await box(buttons[0]!)];
      // Right under the question, or level with it.
      const under = answer.y - card.y - card.height;
      const level = answer.x > card.x + card.width && answer.y < (await box(price(page))).y;
      expect(level || (under >= 0 && under <= 24 && Math.abs(answer.x - card.x) < 2), `at ${width}`).toBe(true);
      // With the content, and not at the bottom of a tall window.
      if (width >= 1280) {
        expect(edit.y).toBeGreaterThanOrEqual(costs.y + costs.height - 1);
        expect(edit.y - costs.y - costs.height, `at ${width}`).toBeLessThanOrEqual(48);
      }
    }
  });

  test('with a very long name “You keep” is in sight at 1024×768 too', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await addCakes(client, [LONG]);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`/cakes/${await idOf(client, LONG)}`);
    await expect(price(page)).toBeVisible();
    const answer = await box(keeps(page));
    expect(answer.y + answer.height).toBeLessThanOrEqual((await box(page.getByRole('link', { name: 'Edit recipe' }))).y);
  });
});

test.describe('the other screens', () => {
  test('the recipe and the costs stand side by side', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/cakes/${await idOf(client)}/edit`);
      const recipe = await box(page.getByRole('list', { name: 'Recipe' }));
      // Without a tap: there is room for them.
      const costs = await box(page.getByLabel('Box'));
      const total = await box(page.getByRole('region', { name: 'So far' }));
      expect(costs.x).toBeGreaterThan(recipe.x + recipe.width);
      expect(costs.y).toBeLessThan(400);
      expect(total.x).toBeGreaterThan(recipe.x + recipe.width);
      expect(total.y).toBeGreaterThan(costs.y);
      expect(recipe.width).toBeGreaterThan(400);
      await expect(page.getByRole('region', { name: 'So far' })).toContainText('64,89 €');
      await page.getByLabel('Markup').fill('100');
      await expect(page.getByRole('region', { name: 'So far' })).toContainText('81,11 €');
      // They stay beside a long recipe.
      await page.evaluate(() => window.scrollTo(0, 9999));
      await expect(page.getByRole('region', { name: 'So far' })).toBeInViewport({ ratio: 1 });
      await button(page, 'Cancel').click();
    }
  });

  test('a recipe with many ingredients never hides the search or its matches', async ({ her: { page, client } }) => {
    await open(page, client);
    await addIngredients(client, 80);
    await page.goto(`/cakes/${await idOf(client)}/edit`);
    const search = page.getByRole('combobox', { name: 'Add an ingredient' });
    for (const text of ['Ingredient 11', 'Ingredient 12', 'Ingredient 13', 'Ingredient 14', 'Ingredient 15']) {
      await search.fill(text);
      // Until the new ones have come from the database, she is offered to add it.
      await expect(page.getByRole('option').first()).toHaveText(new RegExp(`^${text}`));
      await expect(page.getByRole('option').first()).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Enter');
      await expect(page.getByRole('textbox', { name: /^Amount of/ })).toBeFocused();
      await page.keyboard.type('100');
      await page.keyboard.press('Enter');
      await expect(search).toBeFocused();
      await expect(search).toBeInViewport({ ratio: 1 });
    }
    await button(page, 'Save').click();
    await expect(name(page)).toBeVisible();
    await expect(marked(page)).toContainText(CAKE);
  });

  test('the unit stands inside the field of an amount', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const width of [768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/cakes/${await idOf(client)}/edit`);
      await page.locator('[data-row] button').nth(1).click();
      const field = await box(page.locator('[data-row] [data-field]').first());
      const units = await box(page.getByRole('group', { name: 'Unit' }));
      expect(units.y).toBeGreaterThanOrEqual(field.y);
      expect(units.y + units.height).toBeLessThanOrEqual(field.y + field.height);
      expect(units.x + units.width).toBeLessThanOrEqual(field.x + field.width);
    }
  });

  test('the menu’s list stands beside its poster', async ({ her: { page, client } }) => {
    await open(page, client);
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/menu');
      const make = page.getByRole('button', { name: /^Make/ });
      await expect(make).toHaveCount(1);
      const cards = page.getByRole('main').getByRole('list');
      expect((await box(make)).x).toBeGreaterThan((await box(cards)).x + (await box(cards)).width);
      await expect(page.getByText(/of 4 cakes on the menu/)).toBeVisible();
    }
    await page.getByRole('switch', { name: `${OTHER} on the menu` }).click();
    await page.getByRole('button', { name: /^Make/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('the pantry has two columns of cards', async ({ her: { page, client } }) => {
    await open(page, client);
    await page.goto('/pantry');
    const cards = page.getByRole('main').getByRole('listitem');
    const [first, second] = [await box(cards.nth(0)), await box(cards.nth(1))];
    expect(second.y).toBe(first.y);
    expect(second.x).toBeGreaterThan(first.x + first.width);
  });

  test('700 to 1023 px: one column in the middle, and never a card from edge to edge', async ({ her: { page, client } }) => {
    test.setTimeout(90_000);
    await open(page, client);
    const id = await idOf(client);
    for (const width of [700, 768, 900, 1023]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/cakes/${id}`);
      await expect(name(page)).toBeVisible();
      await expect(list(page)).toHaveCount(0);
      const [field, panel] = [await box(price(page)), await box(keeps(page))];
      expect(panel.width).toBeLessThanOrEqual(600);
      expect(panel.x).toBeCloseTo(width - panel.x - panel.width, 0);
      expect(panel.y).toBeGreaterThan(field.y);
      expect((await box(button(page, 'Back'))).x).toBeLessThan(40);
      await price(page).fill(String(width / 10));
      await price(page).press('Enter');
      await arrived(page);
      const [said, back] = [await box(undo(page).locator('..')), await box(button(page, 'Back'))];
      expect(said.x).toBeGreaterThanOrEqual(back.x + back.width);
      for (const path of [`/cakes/${id}/edit`, '/settings', '/pantry', '/menu', '/']) {
        await page.goto(path);
        await expect(page.locator('main button, main a[href]').first()).toBeVisible();
        const widest = await page.evaluate(() => Math.max(...[...document.querySelectorAll('main li, main input')].map((one) => one.getBoundingClientRect().width)));
        expect(widest, `${path} at ${width}`).toBeLessThanOrEqual(730);
        const last = nav(page).getByRole('link').last();
        if (await last.isVisible()) expect((({ x, width: wide }) => x + wide)(await box(last)), 'the navigation').toBeLessThanOrEqual(width / 2 + 330);
      }
    }
  });
});

test.describe('whatever she has', () => {
  for (const [width, height] of [[1280, 800], [1024, 768], [768, 1024]] as const) {
    test(`every screen passes at ${width} px, with long names, 40 cakes and 80 ingredients`, async ({ her: { page, client } }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await seed(client, 'sample');
      await addCakes(client, [LONG, ...many(39)], { description: 'With a very long description that goes on and on, about fruit, cream and everything else that belongs to it.', weight_label: '1,4 kg' });
      await client.from('cakes').update({ my_price: 12345.67 }).eq('name', LONG);
      await addIngredients(client, 80);
      const id = await idOf(client, LONG);
      for (const path of ['/', `/cakes/${id}`, `/cakes/${id}/edit`, '/cakes/new', '/pantry', '/menu', '/settings', '/settings/deleted', '/nowhere']) {
        await page.goto(path);
        await expect(page.getByRole('main').first()).toBeVisible();
        await page.waitForTimeout(700);
        await checkPage(page);
      }
    });
  }

  test('with letters twice as large nothing is cut', async ({ her: { page, client } }) => {
    test.setTimeout(90_000);
    await open(page, client);
    const id = await idOf(client);
    for (const [width, height] of [[1280, 800], [1024, 768], [768, 1024]] as const) {
      await page.setViewportSize({ width, height });
      for (const path of ['/', `/cakes/${id}`, `/cakes/${id}/edit`, '/pantry', '/menu', '/settings']) {
        await page.goto(path);
        await page.waitForTimeout(600);
        const cut = await page.evaluate(async () => {
          const sizes = [...document.querySelectorAll<HTMLElement>('body, body *')].map((element) => [element, parseFloat(getComputedStyle(element).fontSize)] as const);
          for (const [element, size] of sizes) {
            const fitted = element.closest('[style*="--letters"]');
            if (!fitted || (fitted.tagName === 'SECTION' && !element.closest('[data-amount]'))) element.style.fontSize = `${size * 2}px`;
          }
          await new Promise((resolve) => { setTimeout(resolve, 200); });
          const found: string[] = [];
          if (document.documentElement.scrollWidth > window.innerWidth) found.push('the page scrolls sideways');
          const pane = document.querySelector('[data-list]');
          if (pane && pane.scrollWidth > pane.clientWidth) found.push('the list scrolls sideways');
          for (const element of document.querySelectorAll<HTMLElement>('body *')) {
            if (element.childElementCount > 0 || !element.textContent?.trim() || element.closest('[role=group], [hidden]')) continue;
            const { left, right, width } = element.getBoundingClientRect();
            if (width <= 1 || getComputedStyle(element).visibility === 'hidden') continue;
            const card = (element.closest('[data-both] > *') ?? document.body).getBoundingClientRect();
            if (left < card.left - 0.5 || right > card.right + 0.5) found.push(`outside: ${element.textContent}`);
          }
          return found;
        });
        expect(cut, `${path} at ${width}`).toEqual([]);
      }
    }
  });
});

test('the first moment stands where her cakes will', async ({ her: { page, client } }) => {
  await open(page, client);
  const id = await idOf(client);
  for (const path of ['/', `/cakes/${id}`, '/pantry', '/menu']) {
    let answer = () => {};
    const asked = new Promise<void>((resolve) => { answer = resolve; });
    await page.goto('about:blank');
    // Nothing is kept: a first start.
    await page.goto('/oldest.json');
    await page.evaluate(async () => { for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name!); });
    await page.route('**/rest/v1/**', async (route) => { await asked; await route.continue().catch(() => {}); });
    await page.goto(path);
    await expect(page.locator('[data-placeholder] [data-grey]').first()).toBeVisible();
    const places = () => page.evaluate(() => ['[data-list]', '[data-open]', 'nav', '[data-bar]', 'header'].map((one) => {
      const place = document.querySelector(one)?.getBoundingClientRect();
      return place && [one, place.x, place.width, ...(one === 'header' ? [place.height] : [])].join(' ');
    }));
    const before = await places();
    answer();
    await expect(page.locator('[data-placeholder]')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await places(), path).toEqual(before);
    await page.unroute('**/rest/v1/**');
  }
});

test.describe('an iPad with its keyboard over the page', () => {
  test.use({ hasTouch: true });

  /** What stays on the screen while the page scrolls and lies over the field she is in. */
  const over = (page: Page) => page.evaluate(() => {
    const field = (document.activeElement!.closest('[data-field]') ?? document.activeElement!).getBoundingClientRect();
    return [...document.querySelectorAll('body *')].filter((element) => {
      const { position, visibility, opacity } = getComputedStyle(element);
      if (!['fixed', 'sticky'].includes(position) || visibility === 'hidden' || opacity === '0' || element.contains(document.activeElement)) return false;
      const { top, bottom, left, right, width, height } = element.getBoundingClientRect();
      return width > 1 && height > 1 && top < field.bottom && bottom > field.top && left < field.right && right > field.left;
    }).map((element) => element.outerHTML.slice(0, 90));
  });
  const saves = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });

  for (const [width, height, covered] of [[1024, 768, 400], [768, 1024, 330]] as const) {
    const left = height - covered;

    test(`the recipe at ${width}×${height}: nothing stuck, and Save within reach`, async ({ her: { page, client } }) => {
      await page.setViewportSize({ width, height });
      await imitateSafari(page);
      await open(page, client);
      await addIngredients(client, 12);
      const { data: items } = await client.from('ingredients').select('id').like('name', 'Ingredient %');
      const id = await idOf(client);
      const { error } = await client.from('cake_ingredients').insert(items!.map((item, index) => ({ cake_id: id, ingredient_id: item.id, amount: 100, unit: 'g', position: 20 + index })));
      if (error) throw error;
      await page.goto(`/cakes/${id}/edit`);
      await expect(page.locator('[data-row]')).toHaveCount(5 + items!.length);
      const search = page.getByRole('combobox', { name: 'Add an ingredient' });
      for (const offset of [0, 120]) {
        await search.scrollIntoViewIfNeeded();
        await search.focus();
        await keyboard(page, covered, offset);
        expect(await over(page)).toEqual([]);
        // The bar is a part of the page, at its top.
        expect(await page.locator('[data-bar]').evaluate((bar) => Math.round(bar.getBoundingClientRect().top + window.scrollY))).toBe(0);
        const field = await box(search);
        expect(field.y).toBeGreaterThanOrEqual(0);
        expect(field.y + field.height).toBeLessThan(left);
        // Not far below the search, and it can be brought above the keyboard.
        const last = saves(page).last();
        await expect(last).toBeVisible();
        expect((await box(last)).y - field.y).toBeLessThan(width >= 1024 ? 120 : 260);
        await last.evaluate((element) => element.scrollIntoView({ block: 'start' }));
        const save = await box(last);
        expect(save.y).toBeGreaterThanOrEqual(0);
        expect(save.y + save.height).toBeLessThan(left);
        await search.blur();
        await keyboard(page, 0);
        // As before: the bar with Save is up again, and there is only that one.
        await expect.poll(async () => (await box(page.locator('[data-bar]'))).y).toBe(0);
        await expect(saves(page).filter({ visible: true })).toHaveCount(1);
      }
      // The costs beside it don't change their place or size under her finger.
      if (width >= 1024) {
        await page.evaluate(() => window.scrollTo(0, 0));
        const before = [await box(page.getByLabel('Box')), await box(page.getByRole('region', { name: 'So far' }))];
        await page.getByLabel('Box').focus();
        await keyboard(page, covered);
        expect([await box(page.getByLabel('Box')), await box(page.getByRole('region', { name: 'So far' }))]).toEqual(before);
        expect(await over(page)).toEqual([]);
      }
      await checkPage(page);
    });

    test(`a cake at ${width}×${height}: the price and “You keep” above the keyboard`, async ({ her: { page, client } }) => {
      await page.setViewportSize({ width, height });
      await imitateSafari(page);
      await open(page, client);
      await page.goto(`/cakes/${await idOf(client, OTHER)}`);
      const cards = width >= 1024 ? await box(row(page, OTHER)) : null;
      await price(page).click();
      await keyboard(page, covered, 60);
      expect(await over(page)).toEqual([]);
      const [field, answer] = [await box(price(page)), await box(keeps(page))];
      expect(field.y).toBeGreaterThanOrEqual(0);
      expect(answer.y + answer.height).toBeLessThan(left);
      if (cards) expect(await box(row(page, OTHER))).toEqual(cards);
      await price(page).fill('44');
      await price(page).press('Enter');
      await keyboard(page, 0);
      await expect.poll(() => priceOf(client, OTHER)).toBe(44);
      await expect(undo(page)).toBeInViewport({ ratio: 1 });
    });

    test(`a panel at ${width}×${height}: every field and Save above the keyboard`, async ({ her: { page, client } }) => {
      await page.setViewportSize({ width, height });
      await imitateSafari(page);
      await open(page, client);
      await page.goto('/pantry');
      await page.getByRole('main').getByRole('listitem').filter({ hasText: 'Flour' }).getByRole('button').click();
      const panel = page.getByRole('dialog');
      for (const label of ['What did you pay?', 'Shop or brand']) {
        await panel.getByLabel(label).click();
        await keyboard(page, covered, 60);
        const field = await box(panel.getByLabel(label));
        expect(field.y, label).toBeGreaterThanOrEqual(0);
        expect(field.y + field.height, label).toBeLessThan(left);
      }
      const save = panel.getByRole('button', { name: 'Save', exact: true });
      await save.evaluate((element) => element.scrollIntoView({ block: 'end' }));
      await panel.locator('[data-panel]').evaluate((element) => element.scrollTo(0, 9999));
      const place = await box(save);
      expect(place.y).toBeGreaterThanOrEqual(0);
      expect(place.y + place.height).toBeLessThan(left);
      await checkPage(page);
    });
  }

  test('searching the list beside a cake keeps the list and its bar in place', async ({ her: { page, client } }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await imitateSafari(page);
    await seed(client, 'sample');
    await addCakes(client, many(30));
    await page.goto(`/cakes/${await idOf(client)}`);
    const search = page.getByRole('searchbox', { name: 'Find a cake' });
    const first = await box(row(page));
    await search.click();
    await keyboard(page, 400, 60);
    expect(await box(row(page))).toEqual(first);
    await search.fill('number 2');
    await expect(row(page, 'Cake number 2')).toHaveCount(11);
    expect(await over(page)).toEqual([]);
    expect((await box(list(page).locator('[data-bar]'))).y).toBeLessThanOrEqual(0);
  });
});

onSite.describe('a new version', () => {
  onSite.use({ serviceWorkers: 'allow' });

  onSite('is offered beside the list and in the bar of a cake, and she comes back to where she was', async ({ her: { page, client }, site }) => {
    await addCakes(client, many(30));
    await visit(page, client, site);
    await expect(choose(page)).toBeVisible();
    await release(page, site);
    await expect(ready(page)).toBeVisible();
    const [said, left] = [await box(ready(page)), await box(list(page))];
    expect(said.x).toBeGreaterThan(left.x + left.width);
    expect(said.y).toBeGreaterThan((await box(choose(page))).y);
    await checkPage(page);

    await row(page, 'Cake number 22').click();
    await expect(name(page, 'Cake number 22')).toBeVisible();
    const line = side(page).locator('[data-line]');
    await expect(line).toHaveText('A new version is ready');
    // Never while she types.
    await price(page).fill('5');
    await expect(line).toHaveCount(0);
    await page.keyboard.press('Escape');
    await button(page, 'More actions').focus();
    const { y } = await box(marked(page));
    await line.click();
    await press(page, 'Update').click();
    await expect.poll(() => isNew(page).catch(() => false), { timeout: 15_000 }).toBe(true);
    await expect(name(page, 'Cake number 22')).toBeVisible();
    await expect(marked(page)).toContainText('Cake number 22');
    await expect.poll(async () => Math.round((await box(marked(page))).y)).toBe(Math.round(y));
    expect(await priceOf(client, 'Cake number 22')).toBe(51);
  });
});

test('with a mouse the words of a page can be marked', async ({ her: { page, client } }) => {
  await seed(client, 'sample');
  await page.goto('/settings');
  const words = await box(page.getByText('Signed in as'));
  await page.mouse.move(words.x + 2, words.y + words.height / 2);
  await page.mouse.down();
  await page.mouse.move(words.x + words.width / 2, words.y + words.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => String(getSelection()).length)).toBeGreaterThan(5);
});
