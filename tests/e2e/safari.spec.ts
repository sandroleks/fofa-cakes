// What Safari on an iPhone does differently, imitated: see safari.ts.
import type { Page } from '@playwright/test';
import { imitateSafari } from './safari';
import { expect, seed, test } from './session';

test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'an iPhone'));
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
    await page.waitForTimeout(300);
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
