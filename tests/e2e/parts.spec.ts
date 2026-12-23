// The shared parts on their own, on the test page in tests/parts.
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { arrived, expect, test } from './session';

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
  const out = `node_modules/.fofa-e2e-${process.env.E2E_PORT ?? 5174}`;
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

  for (const [width, height] of [[195, 370], [180, 320], [360, 330], [390, 844]] as const) {
    test(`the grip never lies over a title, however long it is (${width}×${height})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const lines: number[] = [];
      for (const title of ['Scale', 'Which price is right?', 'Weight and a long description', 'Cream cheese Philadelphia 300 g saved', 'Supercalifragilisticexpialidocious saved']) {
        await page.goto(`${PARTS}/titled/${encodeURIComponent(title)}`);
        await expect(page.getByRole('dialog')).toBeVisible();
        await arrived(page);
        const { grip, text, close, visible } = await page.evaluate(() => {
          const rect = ({ left, right, top, bottom }: DOMRect) => ({ left, right, top, bottom });
          const range = document.createRange();
          range.selectNodeContents(document.querySelector('dialog h2')!);
          return {
            grip: rect(document.querySelector('[data-handle]')!.getBoundingClientRect()),
            text: [...range.getClientRects()].map(rect),
            close: rect(document.querySelector('dialog [aria-label=Close]')!.getBoundingClientRect()),
            visible: window.innerWidth,
          };
        });
        lines.push(text.length);
        expect(grip.bottom, title).toBeLessThanOrEqual(text[0]!.top);
        // As large as a finger, on the screen, and beside the title.
        expect(close.right - close.left).toBeGreaterThanOrEqual(44);
        expect(close.bottom - close.top).toBeGreaterThanOrEqual(44);
        expect(close.right).toBeLessThanOrEqual(visible);
        for (const line of text) expect(line.right, title).toBeLessThanOrEqual(close.left);
        // The whole head is there to be dragged, not only the short line.
        const { x, y } = { x: (grip.left + grip.right) / 2, y: (grip.top + grip.bottom) / 2 };
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 60, { steps: 6 });
        await page.waitForTimeout(150);
        await page.mouse.move(x, height - 2, { steps: 12 });
        await page.mouse.up();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        // Its step in the history goes a moment later, and would stop the next visit.
        await expect.poll(() => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0)).toBe(0);
      }
      if (width < 200) expect(lines).toEqual(expect.arrayContaining([1, 2, 3]));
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

  test('one that may go first shows at once, and the Undo returns with the time it had left', async ({ page }) => {
    await button(page, 'Page undo').click();
    await page.clock.fastForward(4000);
    await button(page, 'Page ahead').click();
    await expect(shown(page, 'Cake saved')).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
    await page.clock.fastForward(6100);
    await expect(shown(page, 'Deleted')).toBeVisible();
    await page.clock.fastForward(4000);
    await expect(undo(page)).toBeVisible();
    await page.clock.fastForward(2500);
    await expect(undo(page)).toHaveCount(0);
    // Without one it is a plain message like any other.
    await button(page, 'Page ahead').click();
    await expect(shown(page, 'Cake saved')).toBeVisible();
  });

  test('one can lead on, stays as long as Undo, and goes when its news is read', async ({ page }) => {
    await start(page);
    await button(page, 'Page next').click();
    await expect(page.getByText('Cake saved')).toBeVisible();
    await button(page, 'Add another').click();
    await expect(page.getByText('Cake saved')).toHaveCount(0);
    expect(await log(page)).toEqual(['next']);
    await button(page, 'Page next').click();
    await button(page, 'Page news read').click();
    await expect(page.getByText('Cake saved')).toHaveCount(0);
    // An Undo is more than news.
    await button(page, 'Page undo').click();
    await button(page, 'Page news read').click();
    await expect(page.getByText('Deleted')).toBeVisible();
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
    // The toast is the box around its text; the screen less 12 px on each side.
    const all = page.viewportSize()!.width - 24;
    const width = async (text: string) => (await shown(page, text).locator('..').boundingBox())!.width;
    await button(page, 'Page plain').click();
    expect(await width('Saved')).toBe(all);
    await open(page);
    expect(await width('Saved')).toBe(all);
    await button(page, 'Sheet problem').click();
    expect(await width('Not saved')).toBe(all);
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

test.describe('the price format', () => {
  const price = (page: Page) => page.getByLabel('Cover price');

  test('it reads thousands, and writes the cents once she has left', async ({ page }) => {
    await page.goto(`${PARTS}/cover/Lemon cake`);
    await expect(price(page)).toHaveValue('64,89');
    for (const [typed, value, shown] of [['65', 65, '65,00'], ['1.200', 1200, '1200,00'], ['1.234,5', 1234.5, '1234,50']] as const) {
      await price(page).fill(typed);
      await expect(price(page)).toHaveValue(typed);
      expect((await log(page)).at(-1)).toBe(`${value} true`);
      await price(page).blur();
      await expect(price(page)).toHaveValue(shown);
    }
    // Coming back, the whole text is selected.
    await price(page).tap();
    await page.keyboard.type('7');
    await expect(price(page)).toHaveValue('7');
  });

  test('it can be read as the unit beside it says', async ({ page }) => {
    await start(page);
    const field = page.getByLabel('Grams');
    await field.fill('1.200');
    await field.press('Tab');
    await expect(field).toHaveValue('1.200');
    expect((await log(page)).at(-1)).toBe('1200 true');
  });

  test('what is wrong stays as she typed it', async ({ page }) => {
    await page.goto(`${PARTS}/cover/Lemon cake`);
    await price(page).fill('abc');
    await price(page).blur();
    await expect(page.getByText('Enter a number.')).toBeVisible();
    await expect(price(page)).toHaveValue('abc');
  });

  test('a long price gets smaller letters, and is never cut', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`${PARTS}/cover/Lemon cake`);
    // Another font has other widths.
    await page.evaluate(() => document.fonts.ready);
    const size = () => price(page).evaluate((input) => parseFloat(getComputedStyle(input).fontSize));
    expect(await size()).toBe(40);
    await price(page).fill('1234567,89');
    expect(await size()).toBeLessThan(40);
    expect(await price(page).evaluate((input) => input.scrollWidth <= input.clientWidth)).toBe(true);
  });

  test('its result stays in sight with it while the keyboard is open', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(`${PARTS}/cover/Lemon cake`);
    await price(page).tap();
    await page.setViewportSize({ width: 360, height: 340 });
    await expect.poll(async () => {
      const [bar, field, result] = await Promise.all([page.locator('[data-bar]'), price(page), page.getByRole('region', { name: 'Result' })]
        .map(async (part) => (await part.boundingBox())!));
      return field!.y >= bar!.y + bar!.height && result!.y + result!.height <= 340;
    }).toBe(true);
    // The buttons are out of the way, and return with the keyboard gone.
    await expect(page.locator('[data-actions]')).toBeHidden();
    await price(page).blur();
    await page.setViewportSize({ width: 360, height: 640 });
    await expect(page.locator('[data-actions]')).toBeVisible();
  });
});

test.describe('cards, filters and covers', () => {
  test('one filter at a time is pressed, and scrolls into sight', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    const filters = page.getByRole('group', { name: 'Show' });
    await expect(filters.getByRole('button', { pressed: true })).toHaveText(['All']);
    const { width } = page.viewportSize()!;
    const last = filters.getByRole('button', { name: 'Tall ones' });
    expect((await last.boundingBox())!.x).toBeGreaterThan(width);
    await last.press('Enter');
    await expect(filters.getByRole('button', { pressed: true })).toHaveText(['Tall ones']);
    await expect.poll(async () => {
      const box = (await last.boundingBox())!;
      return box.x + box.width;
    }).toBeLessThanOrEqual(width);
    await expect(page.getByText('Showing Tall ones')).toBeVisible();
  });

  test('the filters, or the first card, lie half over the header', async ({ page }) => {
    const over = async (what: ReturnType<Page['locator']>) => {
      const header = (await page.locator('header').boundingBox())!;
      const box = (await what.boundingBox())!;
      const edge = header.y + header.height;
      return box.y < edge && box.y + box.height > edge;
    };
    await page.goto(`${PARTS}/cards`);
    expect(await over(button(page, 'All'))).toBe(true);
    await page.goto(`${PARTS}/over`);
    expect(await over(page.getByText('Over the edge'))).toBe(true);
  });

  test('the search clears and keeps the focus, and Enter puts the keyboard away', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    const search = page.getByRole('searchbox', { name: 'Find a card' });
    await search.fill('lemon');
    await expect(page.getByText('“lemon”')).toBeVisible();
    await button(page, 'Clear search').click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await search.press('Enter');
    await expect(search).not.toBeFocused();
  });

  test('a cover’s title moves into the bar, and its buttons stay in reach', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await page.getByRole('link', { name: 'Honey cake' }).tap();
    await expect(h1(page, 'Honey cake')).toBeVisible();
    const bar = page.locator('[data-bar]');
    await expect(bar).not.toContainText('Honey cake');
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect(bar).toContainText('Honey cake');
    for (const name of ['Back', 'More actions', 'Edit', 'Share']) await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1280, height: 700 });
    // On a computer they stand under the content, and in reach where that is higher than the window.
    for (const top of [0, 9999]) {
      await page.evaluate((y) => window.scrollTo(0, y), top);
      for (const name of ['More actions', 'Edit', 'Share']) await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    const [last, edit] = [(await page.getByText('Row 12').boundingBox())!, (await button(page, 'Edit').boundingBox())!];
    expect(edit.y).toBeGreaterThanOrEqual(last.y + last.height);
    await page.setViewportSize({ width: 390, height: 844 });
    await button(page, 'Back').tap();
    await expect(h1(page, 'Cards')).toBeVisible();
  });

  test('a control beside a card works on its own, and a card can do something here', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    const control = page.getByRole('switch', { name: 'Lemon cake on the menu' });
    await control.tap();
    await expect(control).toBeChecked();
    await expect(h1(page, 'Cards')).toBeVisible();
    const link = (await page.getByRole('link', { name: /^Lemon cake/ }).boundingBox())!;
    expect(link.x + link.width).toBeLessThanOrEqual((await control.boundingBox())!.x);
    await button(page, 'A panel').tap();
    await button(page, 'A card button').tap();
    expect(await log(page)).toEqual(['panel', 'card button']);
  });

  test('every drawing of a list has the same size, on each phone', async ({ page }) => {
    for (const [width, size] of [[390, 92], [360, 76]] as const) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(`${PARTS}/cards`);
      const tiles = await page.locator('li [aria-hidden=true] svg').evaluateAll((all) =>
        all.map((svg) => Math.round(svg.parentElement!.parentElement!.getBoundingClientRect().width)));
      expect(new Set(tiles)).toEqual(new Set([size]));
    }
  });

  test('a form has Cancel instead of Back, and its buttons stay at the bottom', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await page.getByRole('link', { name: 'Edit something' }).tap();
    await expect(h1(page, 'Edit')).toBeVisible();
    await expect(button(page, 'Back')).toHaveCount(0);
    // The label is there for screen readers only.
    await expect(page.getByRole('textbox', { name: 'Amount of flour' })).toHaveValue('600');
    expect((await page.getByText('Amount of flour').boundingBox())!.width).toBeLessThanOrEqual(1);
    for (const [width, height] of [[390, 844], [1280, 700]] as const) {
      await page.setViewportSize({ width, height });
      await button(page, 'Check').click();
      const message = (await page.getByText('Checked').locator('..').boundingBox())!;
      const save = (await button(page, 'Save').boundingBox())!;
      expect(save.y).toBeGreaterThan(height - 90);
      expect(message.y + message.height).toBeLessThanOrEqual(save.y);
      // The last row can be scrolled clear of them.
      await page.evaluate(() => window.scrollTo(0, 9999));
      const last = (await page.getByText('Row 20').boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual((await page.locator('[data-actions]').boundingBox())!.y);
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await button(page, 'Cancel').click();
    await expect(h1(page, 'Cards')).toBeVisible();
  });

  test('a form has the app’s line and messages in its bar, and they cover nothing', async ({ page }) => {
    await page.goto(`${PARTS}/edit`);
    for (const [width, height] of [[390, 844], [360, 640], [1280, 700]] as const) {
      await page.setViewportSize({ width, height });
      await button(page, 'Show the line').click();
      const line = button(page, 'Not saved. See why');
      const boxes = async () => Promise.all([line, button(page, 'Cancel'), h1(page, 'Edit')].map(async (part) => (await part.boundingBox())!));
      const [box, cancel, title] = await boxes();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(cancel!.x + cancel!.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(title!.y);
      // A message lies over the line, and beside Cancel.
      await button(page, 'Check').click();
      await expect(line).toBeHidden();
      const message = (await page.getByText('Checked').locator('..').boundingBox())!;
      expect(message.x).toBeGreaterThanOrEqual(cancel!.x + cancel!.width);
      expect(message.y + message.height).toBeLessThanOrEqual(title!.y);
      await expect(line).toBeVisible({ timeout: 8000 });
      await line.click();
      await expect(line).toHaveCount(0);
    }
    expect(await log(page)).toEqual(['line', 'line', 'line']);
  });

  test('they have no accessibility problems', async ({ page }) => {
    for (const path of ['cards', 'cover/Lemon cake', 'edit']) {
      await page.goto(`${PARTS}/${path}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(violations).toEqual([]);
    }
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

test.describe('fields', () => {
  const look = (page: Page, label: string) => page.getByLabel(label, { exact: true }).evaluate((input) => {
    // A number's look is that of the box around it.
    const box = input.getAttribute('inputmode') === 'decimal' ? input.parentElement! : input;
    const { backgroundColor, borderTopColor, borderTopWidth } = getComputedStyle(box);
    return { fill: backgroundColor, line: borderTopColor, width: borderTopWidth, height: box.getBoundingClientRect().height };
  });
  const NONE = 'rgba(0, 0, 0, 0)';

  test('text and numbers look the same, and each state differs from the others', async ({ page }) => {
    await page.goto(`${PARTS}/fields`);
    const [empty, filled, number, readOnly, readOnlyEmpty, readOnlyNumber, wrong, wrongNumber] = await Promise.all(
      ['Empty', 'Filled', 'Price paid', 'Read only', 'Read only and empty', 'Read only number', 'Wrong text', 'Wrong number'].map((label) => look(page, label)));
    expect(empty!.line).toBe(NONE);
    expect(empty!.fill).not.toBe('rgb(255, 255, 255)');
    expect(filled).toEqual(empty);
    expect(number).toEqual(empty);
    // Not to be filled in: no fill, and a line.
    expect(readOnly!.fill).toBe(NONE);
    expect(readOnly!.line).not.toBe(NONE);
    expect(readOnlyEmpty).toEqual(readOnly);
    expect(readOnlyNumber).toMatchObject({ fill: NONE, line: readOnly!.line });
    expect(wrong!.line).toBe('rgb(150, 52, 3)');
    expect(wrongNumber!.line).toBe(wrong!.line);
    await page.getByLabel('Empty', { exact: true }).focus();
    const inUse = await look(page, 'Empty');
    expect(inUse).toMatchObject({ fill: 'rgb(255, 255, 255)', line: 'rgb(181, 23, 75)', height: empty!.height });
    await page.getByLabel('Price paid').focus();
    expect(await look(page, 'Price paid')).toEqual(inUse);
  });

  test('the unit is chosen in the phone’s own list, and asks only when it is needed', async ({ page }) => {
    await page.goto(`${PARTS}/fields`);
    const unit = page.getByRole('combobox', { name: 'Unit' });
    const shown = page.locator('select + span');
    expect((await unit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(shown).toHaveText('Unit');
    const pale = await shown.evaluate((element) => getComputedStyle(element).backgroundColor);
    await page.getByLabel('Package').fill('5');
    await expect(unit).toHaveAttribute('aria-invalid', 'true');
    await expect.poll(() => shown.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(58, 15, 34)');
    expect(pale).toBe('rgb(255, 255, 255)');
    await unit.selectOption('piece');
    await expect(shown).toHaveText('pc');
    await expect(unit).not.toHaveAttribute('aria-invalid');
    await expect(unit.locator('option')).toHaveText(['g', 'kg', 'pieces']);
  });

  test('they have no accessibility problems', async ({ page }) => {
    await page.goto(`${PARTS}/fields`);
    await page.getByLabel('Package').fill('5');
    await page.waitForTimeout(300);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(violations).toEqual([]);
  });
});
