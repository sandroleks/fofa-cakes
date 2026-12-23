// What Safari on an iPhone does differently, imitated: see safari.ts.
import type { Page } from '@playwright/test';
import { imitateSafari, keyboard } from './safari';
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

test('on Android nothing of all this happens, also if the keyboard is told of before the page gets smaller', async ({ her: { page, client }, browserName }) => {
  test.skip(browserName !== 'chromium', 'an Android phone');
  await page.addInitScript(() => {
    const real = window.visualViewport!;
    const fake = Object.assign(new EventTarget(), { less: 0 });
    Object.defineProperties(fake, {
      height: { get: () => real.height - fake.less }, width: { get: () => real.width }, scale: { get: () => real.scale }, offsetTop: { get: () => real.offsetTop },
    });
    real.addEventListener('resize', () => fake.dispatchEvent(new Event('resize')));
    Object.defineProperty(window, 'visualViewport', { value: fake });
  });
  await seed(client, 'sample');
  await page.goto('/cakes/new');
  const hours = page.getByLabel('Your hours');
  await hours.waitFor();
  await hours.focus();
  const early = (less: number) => page.evaluate((less) => {
    Object.assign(window.visualViewport!, { less }).dispatchEvent(new Event('resize'));
  }, less);
  await early(409);
  await page.waitForTimeout(50);
  expect(await page.locator('[data-over]').count()).toBe(0);
  await early(0);
  await page.setViewportSize({ width: 440, height: 485 });
  await page.waitForTimeout(250);
  expect(await page.locator('[data-over]').count()).toBe(0);
  // The bar and the totals stay on the screen, and the field between them.
  const at = await page.evaluate(() => ['[data-bar]', ':focus', '[data-totals]'].map((which) => {
    const { top, bottom } = document.querySelector(which)!.getBoundingClientRect();
    return [Math.round(top), Math.round(bottom)] as const;
  }));
  expect(at[0]![0]).toBe(0);
  expect(at[1]![0]).toBeGreaterThanOrEqual(at[0]![1]);
  expect(at[1]![1]).toBeLessThanOrEqual(at[2]![0]);
  expect(at[2]![1]).toBe(485);
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(1);
});

test('where the page itself gets smaller, as on Android, a panel stands above the keyboard as before', async ({ her: { page }, browserName }) => {
  test.skip(browserName !== 'chromium', 'an Android phone');
  await page.goto('/pantry');
  await button(page, 'Add ingredient').first().tap();
  await arrived(page);
  await page.setViewportSize({ width: 440, height: 485 });
  await page.waitForTimeout(250);
  expect(await page.locator('[data-over]').count()).toBe(0);
  const { top, buttons } = await page.evaluate(() => {
    const panel = document.querySelector('dialog[open] [data-panel]')!;
    return { top: panel.getBoundingClientRect().top, buttons: panel.querySelector('[data-body] + *')!.lastElementChild!.getBoundingClientRect().bottom };
  });
  expect(top).toBeGreaterThanOrEqual(0);
  expect(485 - buttons).toBeGreaterThanOrEqual(0);
  expect(485 - buttons).toBeLessThan(20);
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
  // Every movement that begins from here on waits where it begins.
  await page.evaluate(() => {
    const { animate } = Element.prototype;
    Element.prototype.animate = function held(...how) {
      const animation = animate.apply(this, how);
      animation.pause();
      return animation;
    };
  });
  await page.getByLabel('Field 1').focus();
  await keyboard(page, 409, 60);
  expect(Math.abs(await top() - before)).toBeLessThan(2);
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
  // It fills the screen now.
  const at = (await panel.boundingBox())!;
  expect(at.y).toBeLessThan(130);
  expect(Math.round(at.y + at.height)).toBe(894);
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
