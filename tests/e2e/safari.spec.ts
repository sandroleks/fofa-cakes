// What Safari on an iPhone does differently, imitated: see safari.ts.
import type { Page } from '@playwright/test';
import { imitateSafari, keyboard, seen } from './safari';
import { arrived, expect, seed, test } from './session';

test.beforeEach(({}, info) => test.skip(!['phone', 'iphone'].includes(info.project.name), 'an iPhone'));
test.use({ viewport: { width: 440, height: 894 } });

const SUGAR = 'White sugar 1 kg';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

/** What reaches further to the right than its panel or the screen, and whether it can be pushed sideways. */
const tooWide = (page: Page) => page.evaluate(() => {
  const body = document.querySelector('dialog [data-body]') ?? document.scrollingElement!;
  const { right } = body.getBoundingClientRect();
  body.scrollLeft = 50;
  const pushed = body.scrollLeft;
  body.scrollLeft = 0;
  return {
    pushed,
    wide: [...body.querySelectorAll('*')].filter((one) => one.getBoundingClientRect().right > right + 0.5).map((one) => one.tagName),
  };
});

test.describe('nothing slides sideways', () => {
  test.beforeEach(async ({ her: { page, client } }) => {
    await imitateSafari(page);
    await seed(client, 'sample');
    await page.goto('/pantry');
    await page.getByRole('button').filter({ hasText: SUGAR }).tap();
    await expect(dialog(page)).toBeVisible();
    await arrived(page);
  });

  test('the date field is as wide and as high as the others, also when it is empty', async ({ her: { page } }) => {
    expect(await tooWide(page)).toEqual({ pushed: 0, wide: [] });
    const date = page.getByLabel('Last checked');
    const shop = (await page.getByLabel('Shop or brand').boundingBox())!;
    for (const value of ['2026-07-18', '']) {
      await date.fill(value);
      const { x, width, height } = (await date.boundingBox())!;
      expect({ x, width, height: Math.round(height) }).toEqual({ x: shop.x, width: shop.width, height: Math.round(shop.height) });
    }
    expect(await date.evaluate((input) => getComputedStyle(input).textAlign)).not.toBe('center');
  });

  test('even something that is too wide can’t push the panel sideways', async ({ her: { page } }) => {
    await page.addStyleTag({ content: 'input[type=date] { min-width: calc(100% + 80px) !important; max-width: none !important; }' });
    expect((await tooWide(page)).pushed).toBe(0);
    expect(await dialog(page).locator('[data-body]').evaluate((body) => getComputedStyle(body).touchAction)).toBe('pan-y pinch-zoom');
  });
});

/** The parts of a panel that must stay in sight, and the field in use. */
const partsOf = async (page: Page) => page.evaluate(() => {
  const at = (element: Element | null | undefined) => {
    const { top, bottom } = element!.getBoundingClientRect();
    return { top, bottom };
  };
  const panel = document.querySelector('dialog[open] [data-panel]')!;
  return {
    handle: at(panel.querySelector('[data-handle]')),
    title: at(panel.querySelector('h2')),
    close: at(panel.querySelector('[aria-label=Close]')),
    field: at(document.activeElement),
    body: at(panel.querySelector('[data-body]')),
    buttons: at(panel.querySelector('[data-body] + *')?.lastElementChild),
  };
});
/** The room Safari's address pill needs above the keyboard's bar. */
const PILL = 38;

test.describe('a panel follows the part of the screen that is left', () => {
  const open = async (page: Page) => {
    await page.goto('/pantry');
    await button(page, 'Add ingredient').first().tap();
    await expect(dialog(page)).toBeVisible();
    await arrived(page);
  };

  for (const [phone, size, covered, moved] of [
    ['a large iPhone', { width: 440, height: 894 }, 409, 60],
    ['a large iPhone whose page stayed where it was', { width: 440, height: 894 }, 409, 0],
    ['an iPhone SE', { width: 375, height: 548 }, 260, 120],
  ] as const) {
    test(`on ${phone}`, async ({ her: { page } }) => {
      await page.setViewportSize(size);
      await imitateSafari(page);
      await open(page);
      const before = await partsOf(page);
      await keyboard(page, covered, moved);
      const { top, bottom } = await seen(page);
      const { handle, title, close, field, body, buttons } = await partsOf(page);
      for (const part of [handle, title, close, buttons]) expect(part.top).toBeGreaterThanOrEqual(top);
      expect(buttons.bottom).toBeLessThanOrEqual(bottom - PILL);
      expect(title.bottom).toBeLessThanOrEqual(body.top + 1);
      expect(field.top).toBeGreaterThanOrEqual(body.top);
      expect(field.bottom).toBeLessThanOrEqual(body.bottom);

      // The last field too, once she is in it.
      await page.getByLabel('Shop or brand').focus();
      await page.waitForTimeout(100);
      const last = await partsOf(page);
      expect(last.field.top).toBeGreaterThanOrEqual(last.body.top);
      expect(last.field.bottom).toBeLessThanOrEqual(last.body.bottom);

      // iOS 26 sometimes leaves a few points over when the keyboard has gone.
      await page.getByRole('textbox').first().focus();
      await keyboard(page, 24, 24);
      expect(await partsOf(page)).toEqual(before);
    });
  }

  test('from the home screen there is no address pill to keep clear of', async ({ her: { page } }) => {
    await imitateSafari(page, { standalone: true });
    await open(page);
    await keyboard(page, 409, 0);
    const { buttons } = await partsOf(page);
    const { bottom } = await seen(page);
    expect(bottom - buttons.bottom).toBeGreaterThanOrEqual(0);
    expect(bottom - buttons.bottom).toBeLessThan(20);
  });

  test('where the page itself gets smaller, as on Android, nothing is added', async ({ her: { page }, browserName }) => {
    test.skip(browserName !== 'chromium', 'an Android phone');
    await open(page);
    await page.setViewportSize({ width: 440, height: 485 });
    await page.waitForTimeout(250);
    const { buttons, handle } = await partsOf(page);
    expect(handle.top).toBeGreaterThanOrEqual(0);
    expect(485 - buttons.bottom).toBeLessThan(20);
    expect(await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return ['--above', '--below', '--pill'].map((name) => parseFloat(root.getPropertyValue(name)));
    })).toEqual([0, 0, 0]);
  });
});

test.describe('the page follows it too', () => {
  test('the recipe’s totals lie above the keyboard, and the field in use between them and the bar', async ({ her: { page, client } }) => {
    await imitateSafari(page);
    await seed(client, 'sample');
    await page.goto('/cakes/new');
    const search = page.getByRole('combobox');
    await search.waitFor();
    for (const field of [search, page.getByLabel('Your hours')]) {
      await field.focus();
      await keyboard(page, 409, 40);
      const { top, bottom } = await seen(page);
      const at = await page.evaluate(() => Object.fromEntries(
        (['[data-bar]', '[data-totals] dl', ':focus'] as const).map((which) => [which, (({ top, bottom }) => ({ top, bottom }))(document.querySelector(which)!.getBoundingClientRect())]),
      ));
      expect(at['[data-bar]']!.top).toBeGreaterThanOrEqual(top - 5);
      expect(at['[data-totals] dl']!.bottom).toBeLessThanOrEqual(bottom - 30);
      expect(at[':focus']!.top).toBeGreaterThanOrEqual(at['[data-bar]']!.bottom);
      expect(at[':focus']!.bottom).toBeLessThanOrEqual(at['[data-totals] dl']!.top);
      await field.blur();
      await keyboard(page, 0, 0);
    }
    expect((await page.locator('[data-totals]').boundingBox())!.y).toBeGreaterThan(700);
  });
});

test.describe('what Safari can’t do', () => {
  test('without showPicker the unit is one tap away, and the form goes on', async ({ her: { page } }) => {
    await imitateSafari(page);
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.goto('/pantry');
    await button(page, 'Add ingredient').first().tap();
    await page.getByRole('textbox', { name: 'Ingredient', exact: true }).fill('Fermento');
    await page.getByLabel('What did you pay?').fill('0,45');
    await page.getByLabel('Package').fill('5');
    await page.getByLabel('Package').press('Enter');
    const unit = page.getByRole('combobox', { name: 'Unit' });
    await expect(unit).toBeFocused();
    await expect(page.getByText('Choose a unit for the package.')).toBeVisible();
    // It has turned dark.
    await expect(unit.locator('+ span')).toHaveCSS('background-color', 'rgb(58, 15, 34)');
    await unit.selectOption('g');
    await expect(page.getByLabel('Shop or brand')).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('without field-sizing long texts still grow', async ({ her: { page, client } }) => {
    await imitateSafari(page);
    await seed(client, 'sample');
    await page.goto('/pantry');
    await button(page, 'Add ingredient').first().tap();
    const name = page.getByRole('textbox', { name: 'Ingredient', exact: true });
    const height = async () => (await name.boundingBox())!.height;
    const one = await height();
    await name.fill('Extra long imported Madagascan vanilla bean paste with seeds, organic');
    expect(await height()).toBeGreaterThan(one + 20);
    expect(await name.evaluate((field) => field.scrollHeight - field.clientHeight)).toBeLessThanOrEqual(0);
    await name.fill('Mel');
    expect(await height()).toBeCloseTo(one, 1);
  });

  test('an iPhone finds no field that asks for her own name', async ({ her: { page } }) => {
    await imitateSafari(page);
    for (const path of ['/pantry', '/cakes/new']) {
      await page.goto(path);
      if (path === '/pantry') await button(page, 'Add ingredient').first().tap();
      await page.getByRole('textbox').first().waitFor();
      const about = await page.locator('input, textarea').evaluateAll((fields) => fields.map((field) => [
        ...[...(field as HTMLInputElement).labels ?? []].map((label) => label.textContent),
        ...['id', 'name', 'aria-label', 'placeholder', 'class', 'autocomplete'].map((one) => field.getAttribute(one)),
      ].join(' ')));
      expect(about.filter((text) => /name/i.test(text))).toEqual([]);
    }
  });
});

test('a panel rises to its place and stays there: the field that gets the focus doesn’t push it', async ({ her: { page } }) => {
  await page.goto('/pantry');
  await button(page, 'Add ingredient').first().waitFor();
  await page.evaluate(() => {
    const seen: { top: number; scrolled: number }[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const panel = document.querySelector('dialog[open] [data-panel]');
      if (panel) seen.push({ top: panel.getBoundingClientRect().top, scrolled: panel.parentElement!.scrollTop });
      requestAnimationFrame(look);
    };
    look();
  });
  await button(page, 'Add ingredient').first().tap();
  await expect(dialog(page).getByRole('textbox').first()).toBeFocused();
  await page.waitForTimeout(500);
  const seen = await page.evaluate(() => (window as unknown as { seen: { top: number; scrolled: number }[] }).seen);
  const place = seen.at(-1)!.top;
  expect(seen.length).toBeGreaterThan(5);
  expect(Math.max(...seen.map(({ scrolled }) => scrolled))).toBe(0);
  // From below, and never past its place.
  expect(seen[0]!.top).toBeGreaterThan(place + 50);
  expect(Math.min(...seen.map(({ top }) => top))).toBeGreaterThanOrEqual(place - 1);
});

test('the keyboard comes while the panel rises, and neither makes it jump', async ({ page }) => {
  await imitateSafari(page);
  await page.goto('http://localhost:' + (Number(process.env.E2E_PORT ?? 5174) + 1) + '/long');
  await button(page, 'Add item').tap();
  const panel = dialog(page).locator('[data-panel]');
  await expect(panel).toBeVisible();
  // Half way up, for as long as the keyboard takes here.
  await page.evaluate(() => document.getAnimations().forEach((animation) => {
    animation.pause();
    animation.currentTime = 100;
  }));
  const top = () => panel.evaluate((element) => element.getBoundingClientRect().top);
  const before = await top();
  await page.getByLabel('Field 1').focus();
  // Every movement that begins from here on waits where it begins.
  await page.evaluate(() => {
    const { animate } = Element.prototype;
    Element.prototype.animate = function held(...how) {
      const animation = animate.apply(this, how);
      animation.pause();
      return animation;
    };
  });
  await keyboard(page, 409, 60);
  expect(Math.abs(await top() - before)).toBeLessThan(2);
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
  const { bottom, top: edge } = await seen(page);
  const at = (await panel.boundingBox())!;
  expect(at.y).toBeGreaterThanOrEqual(edge);
  expect(at.y + at.height).toBeLessThanOrEqual(bottom);
});

test('a panel opened by a tap shows no ring around its first button, and one opened by keyboard does', async ({ her: { page, client } }) => {
  await seed(client, 'sample');
  await page.goto('/');
  await page.getByRole('main').getByRole('link').filter({ hasText: 'cheesecake' }).first().tap();
  const more = button(page, 'More actions');
  const ring = () => dialog(page).evaluate(() => {
    const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!);
    return outlineStyle === 'none' || outlineWidth === '0px' ? 'none' : document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent;
  });
  await more.tap();
  await expect(dialog(page)).toBeVisible();
  await arrived(page);
  expect(await ring()).toBe('none');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await arrived(page);
  expect(await ring()).not.toBe('none');
});
