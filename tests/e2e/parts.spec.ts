// The shared parts on their own, on the test page in tests/parts.
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './session';

const PARTS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 1}`;

const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sheet = (page: Page, name = 'First') => page.getByRole('dialog', { name, exact: true });
const log = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);
/** How many sheet entries she is standing on. Zero means a clean history. */
const depth = (page: Page) => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0);
const clean = (page: Page) => expect.poll(() => depth(page)).toBe(0);

async function start(page: Page) {
  await page.goto(PARTS);
  await button(page, 'Go to parts').click();
  await expect(h1(page, 'Parts')).toBeVisible();
}
const open = (page: Page) => button(page, 'Open sheet').click();

/** Back once from Parts is Start: nothing was left in between. */
async function backToStart(page: Page) {
  await page.goBack();
  await expect(h1(page, 'Start')).toBeVisible();
}

/** Stays as it is for a moment, so a late step through history would show. */
async function stays(page: Page, title: string) {
  await page.waitForTimeout(150);
  await expect(h1(page, title)).toBeVisible();
}

test('the app’s build doesn’t contain the test page', () => {
  const out = 'node_modules/.fofa-e2e';
  const files = readdirSync(out, { recursive: true, encoding: 'utf8' });
  expect(files.filter((file) => file.includes('parts'))).toEqual([]);
  for (const file of files.filter((name) => /\.(js|html|css)$/.test(name))) {
    expect(readFileSync(join(out, file), 'utf8')).not.toContain('fofa-parts-page');
  }
});

test.describe('sheets', () => {
  const closings: [string, (page: Page) => Promise<unknown>][] = [
    ['Escape', (page) => page.keyboard.press('Escape')],
    ['the close button', (page) => sheet(page).getByRole('button', { name: 'Close', exact: true }).click()],
    ['a tap outside', (page) => page.mouse.click(10, 10)],
    ['back', (page) => page.goBack()],
  ];
  for (const [how, close] of closings) {
    test(`${how} closes it, gives the focus back and leaves no step`, async ({ page }) => {
      await start(page);
      await open(page);
      await expect(sheet(page)).toBeVisible();
      await expect.poll(() => depth(page)).toBe(1);
      await close(page);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(button(page, 'Open sheet')).toBeFocused();
      await clean(page);
      await stays(page, 'Parts');
      await backToStart(page);
    });
  }

  test('one sheet replacing another leaves one step', async ({ page }) => {
    await start(page);
    await open(page);
    await button(page, 'Next sheet').click();
    await expect(sheet(page, 'Second')).toBeVisible();
    await stays(page, 'Parts');
    await expect(sheet(page, 'Second')).toBeVisible();
    await expect.poll(() => depth(page)).toBe(1);
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await backToStart(page);
  });

  test('the field marked for it gets the focus', async ({ page }) => {
    await start(page);
    await open(page);
    await button(page, 'Next sheet').click();
    await expect(page.getByLabel('Note')).toBeFocused();
  });

  for (const [how, close] of [
    ['Escape', (page: Page) => page.keyboard.press('Escape')],
    ['back', (page: Page) => page.goBack()],
    ['its close button', (page: Page) => sheet(page, 'Child').getByRole('button', { name: 'Close', exact: true }).click()],
  ] as const) {
    test(`a sheet inside a sheet: ${how} closes only the inner one`, async ({ page }) => {
      await start(page);
      await open(page);
      await button(page, 'Child sheet').click();
      await expect(sheet(page, 'Child')).toBeVisible();
      await expect.poll(() => depth(page)).toBe(2);
      await close(page);
      await expect(sheet(page, 'Child')).toHaveCount(0);
      await stays(page, 'Parts');
      await expect(sheet(page)).toBeVisible();
      await expect.poll(() => depth(page)).toBe(1);
      await page.goBack();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await backToStart(page);
    });
  }

  test('closing both at once leaves no step', async ({ page }) => {
    await start(page);
    await open(page);
    await button(page, 'Child sheet').click();
    await button(page, 'Close both').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await clean(page);
    await stays(page, 'Parts');
    await backToStart(page);
  });

  for (const name of ['Leave', 'Close and leave', 'Leave from child']) {
    test(`${name}: back returns to the screen under the sheet`, async ({ page }) => {
      await start(page);
      await open(page);
      if (name === 'Leave from child') await button(page, 'Child sheet').click();
      await button(page, name).click();
      await expect(h1(page, 'Done')).toBeVisible();
      await stays(page, 'Done');
      await clean(page);
      await page.goBack();
      await expect(h1(page, 'Parts')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await backToStart(page);
    });
  }

  for (const name of ['Back with the sheet open', 'Close and go back', 'Close, wait, go back']) {
    test(`${name}: lands on the previous screen`, async ({ page }) => {
      await start(page);
      await open(page);
      await button(page, name).click();
      await expect(h1(page, 'Start')).toBeVisible();
      await stays(page, 'Start');
      await clean(page);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test(`${name}: also when the screen was opened by its address`, async ({ page }) => {
      await page.goto(`${PARTS}/parts`);
      await open(page);
      await button(page, name).click();
      await expect(h1(page, 'Start')).toBeVisible();
      await stays(page, 'Start');
      await expect(page).toHaveURL(`${PARTS}/`);
      await clean(page);
    });
  }

  test('a sheet’s step left after a reload is dropped', async ({ page }) => {
    await start(page);
    await open(page);
    await expect.poll(() => depth(page)).toBe(1);
    await page.reload();
    await expect(h1(page, 'Parts')).toBeVisible();
    await clean(page);
    await stays(page, 'Parts');
    await backToStart(page);
  });
});

test.describe('toasts', () => {
  const shown = (page: Page, text: string) => page.getByText(text, { exact: true });
  const undo = (page: Page) => button(page, 'Undo');
  const inSheet = (page: Page) => sheet(page).getByRole('status');

  test.beforeEach(async ({ page }) => {
    await page.clock.install();
    await start(page);
  });

  test('a plain one stays six seconds', async ({ page }) => {
    await button(page, 'Page plain').click();
    await expect(page.getByRole('status')).toHaveText('Saved');
    await page.clock.fastForward(5800);
    await expect(shown(page, 'Saved')).toBeVisible();
    await page.clock.fastForward(300);
    await expect(shown(page, 'Saved')).toHaveCount(0);
  });

  test('a problem is announced as one', async ({ page }) => {
    await button(page, 'Page problem').click();
    await expect(page.getByRole('alert').filter({ hasText: 'Not saved' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('');
  });

  test('Undo stays ten seconds, pauses while focused or touched, and undoes', async ({ page }) => {
    await button(page, 'Page undo').click();
    await page.clock.fastForward(9000);
    await undo(page).focus();
    await page.clock.fastForward(20_000);
    await expect(undo(page)).toBeVisible();
    await undo(page).blur();
    await page.clock.fastForward(500);
    await expect(undo(page)).toBeVisible();
    await shown(page, 'Deleted').dispatchEvent('pointerdown');
    await page.clock.fastForward(20_000);
    await expect(undo(page)).toBeVisible();
    await shown(page, 'Deleted').dispatchEvent('pointerup');
    await undo(page).click();
    await expect(undo(page)).toHaveCount(0);
    expect(await log(page)).toContain('undo');
  });

  test('a plain one waits for a running Undo', async ({ page }) => {
    await button(page, 'Page undo').click();
    await page.clock.fastForward(4000);
    await button(page, 'Page plain').click();
    await expect(shown(page, 'Deleted')).toBeVisible();
    await expect(shown(page, 'Saved')).toHaveCount(0);
    await page.clock.fastForward(6100);
    await expect(shown(page, 'Saved')).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
  });

  test('a waiting plain one shows once Undo is used', async ({ page }) => {
    await button(page, 'Page undo').click();
    await button(page, 'Page plain').click();
    await undo(page).click();
    await expect(shown(page, 'Saved')).toBeVisible();
  });

  test('a problem shows at once, then Undo returns with the time it had left', async ({ page }) => {
    await button(page, 'Page undo').click();
    await page.clock.fastForward(7000);
    await button(page, 'Page problem').click();
    await expect(shown(page, 'Not saved')).toBeVisible();
    await expect(shown(page, 'Deleted')).toHaveCount(0);
    await page.clock.fastForward(6100);
    await expect(shown(page, 'Deleted')).toBeVisible();
    await page.clock.fastForward(2500);
    await expect(shown(page, 'Deleted')).toBeVisible();
    await page.clock.fastForward(700);
    await expect(shown(page, 'Deleted')).toHaveCount(0);
  });

  test('an Undo raised while a problem shows waits until it was readable for four seconds', async ({ page }) => {
    await button(page, 'Page problem').click();
    await page.clock.fastForward(1000);
    await button(page, 'Page undo').click();
    await expect(shown(page, 'Not saved')).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
    await page.clock.fastForward(2800);
    await expect(shown(page, 'Not saved')).toBeVisible();
    await page.clock.fastForward(300);
    await expect(shown(page, 'Deleted')).toBeVisible();
    await expect(shown(page, 'Not saved')).toHaveCount(0);
    // And it still has all its own time.
    await page.clock.fastForward(9800);
    await expect(undo(page)).toBeVisible();
    await page.clock.fastForward(300);
    await expect(undo(page)).toHaveCount(0);
  });

  test('a problem already read makes way for Undo at once', async ({ page }) => {
    await button(page, 'Page problem').click();
    await page.clock.fastForward(4500);
    await button(page, 'Page undo').click();
    await expect(shown(page, 'Deleted')).toBeVisible();
    await expect(shown(page, 'Not saved')).toHaveCount(0);
  });

  test('it moves into an open sheet, keeps its time and can be used there', async ({ page }) => {
    await button(page, 'Page undo').click();
    await page.clock.fastForward(8000);
    await open(page);
    await expect(inSheet(page)).toHaveText(/Deleted/);
    await page.clock.fastForward(1500);
    await expect(inSheet(page)).toHaveText(/Deleted/);
    await page.clock.fastForward(700);
    await expect(shown(page, 'Deleted')).toHaveCount(0);

    await button(page, 'Sheet undo').click();
    await expect(inSheet(page)).toHaveText(/Deleted/);
    await undo(page).click();
    await expect(shown(page, 'Deleted')).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    expect(await log(page)).toEqual(['undo']);
  });

  test('it is as wide as the screen allows, with or without a sheet', async ({ page }) => {
    // The toast is the box around its text; 390 px less 12 px on each side.
    const width = async (text: string) => (await shown(page, text).locator('..').boundingBox())!.width;
    await button(page, 'Page plain').click();
    expect(await width('Saved')).toBe(366);
    await open(page);
    expect(await width('Saved')).toBe(366);
    await button(page, 'Sheet problem').click();
    expect(await width('Not saved')).toBe(366);
  });

  test('in a sheet it covers no button, and follows her out', async ({ page }) => {
    await open(page);
    // Both live regions are there before anything is said.
    await expect(inSheet(page)).toHaveCount(1);
    await expect(sheet(page).locator('[aria-live="assertive"]')).toHaveCount(1);
    await button(page, 'Sheet problem').click();
    await expect(sheet(page).getByRole('alert')).toHaveText('Not saved');
    const toast = (await shown(page, 'Not saved').locator('..').boundingBox())!;
    for (const other of await sheet(page).getByRole('button').all()) {
      const box = (await other.boundingBox())!;
      const apart = box.y >= toast.y + toast.height || box.y + box.height <= toast.y;
      expect(apart, await other.textContent() ?? 'close').toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveText('Not saved');
  });
});

test.describe('number field', () => {
  const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

  test.beforeEach(async ({ page }) => { await start(page); });

  test('a long number that is only looked at stays exact', async ({ page }) => {
    await expect(field(page, 'Price')).toHaveValue('149,383');
    await expect(field(page, 'Price')).toHaveAttribute('inputmode', 'decimal');
    await field(page, 'Price').focus();
    await field(page, 'Price').blur();
    expect(await log(page)).toEqual([]);
  });

  test('“1,” on the way to “1,50”, then clearing', async ({ page }) => {
    const price = field(page, 'Price');
    await price.fill('1,');
    await expect(price).toHaveValue('1,');
    await price.press('End');
    await price.pressSequentially('50');
    await expect(price).toHaveValue('1,50');
    await price.fill('');
    await expect(price).toHaveValue('');
    await price.fill('abc');
    await expect(price).toHaveValue('abc');
    expect((await log(page)).slice(-2)).toEqual(['null true', 'null false']);
  });

  test('a value set from outside replaces what she typed, valid or not', async ({ page }) => {
    await field(page, 'Price').fill('abc');
    await button(page, 'Use 65').click();
    await expect(field(page, 'Price')).toHaveValue('65');
    await field(page, 'Price').fill('12,30');
    await button(page, 'Clear price').click();
    await expect(field(page, 'Price')).toHaveValue('');

    // The screen kept 5 while the text was wrong, and now clears it.
    await field(page, 'Kept').fill('abc');
    await button(page, 'Clear kept').click();
    await expect(field(page, 'Kept')).toHaveValue('');
  });

  test('a value that comes back late doesn’t overwrite her typing', async ({ page }) => {
    const slow = field(page, 'Slow');
    await slow.pressSequentially('1');
    await page.waitForTimeout(200);
    await slow.pressSequentially('2,5');
    for (let i = 0; i < 8; i += 1) {
      await expect(slow).toHaveValue('12,5');
      await page.waitForTimeout(100);
    }
  });

  test('a new reset key drops what she typed, also when the value was already empty', async ({ page }) => {
    await field(page, 'Reset').fill('abc');
    await button(page, 'Reset field').click();
    await expect(field(page, 'Reset')).toHaveValue('');
  });
});

test('the parts have no accessibility problems', async ({ page }) => {
  await start(page);
  for (const step of [async () => {}, () => open(page)]) {
    await step();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(violations).toEqual([]);
  }
});
