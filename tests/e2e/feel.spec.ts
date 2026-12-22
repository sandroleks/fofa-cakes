// How the shared parts feel under a thumb: dragging, pressing, scrolling, typing, moving.
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './session';

const PARTS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 1}`;

const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const depth = (page: Page) => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const log = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);

const box = async (target: Locator) => (await target.boundingBox())!;

/** A real touch drag, straight down from the middle of `target`. */
async function drag(page: Page, target: Locator, distance: number, { steps, pause }: { steps: number; pause: number }, lift = true) {
  const from = await box(target);
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  const touch = await page.context().newCDPSession(page);
  const send = (type: string, at?: number) => touch.send('Input.dispatchTouchEvent', {
    type: type as 'touchStart', touchPoints: at === undefined ? [] : [{ x, y: at }],
  });
  await send('touchStart', y);
  for (let step = 1; step <= steps; step += 1) {
    await page.waitForTimeout(pause);
    await send('touchMove', y + (distance * step) / steps);
  }
  if (lift) await send('touchEnd');
  return () => send('touchEnd');
}

test.describe('a sheet and the thumb', () => {
  const panel = (page: Page) => page.getByRole('dialog').locator('[data-panel]');
  const handle = (page: Page) => page.getByRole('dialog').locator('[data-handle]');

  test.beforeEach(async ({ page }) => {
    await page.goto(PARTS);
    await button(page, 'Go to parts').click();
    await button(page, 'Open sheet').click();
    await expect(handle(page)).toBeVisible();
    // Let it finish rising.
    await page.waitForTimeout(300);
  });

  test('it follows the finger and springs back after a short drag', async ({ page }) => {
    const before = await box(panel(page));
    const lift = await drag(page, handle(page), before.height * 0.2, { steps: 10, pause: 50 }, false);
    await expect.poll(async () => Math.round((await box(panel(page))).y - before.y)).toBeGreaterThan(before.height * 0.15);
    await lift();
    await expect.poll(async () => Math.round((await box(panel(page))).y)).toBe(Math.round(before.y));
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(() => depth(page)).toBe(1);
  });

  test('past a third of its height it closes, by the handle or the title', async ({ page }) => {
    for (const grip of [handle(page), page.getByRole('heading', { name: 'First' })]) {
      const { height } = await box(panel(page));
      await drag(page, grip, height * 0.45, { steps: 10, pause: 50 });
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(() => depth(page)).toBe(0);
      await button(page, 'Open sheet').click();
      await page.waitForTimeout(300);
    }
  });

  test('a quick flick closes it', async ({ page }) => {
    await drag(page, handle(page), 90, { steps: 2, pause: 8 });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(h1(page, 'Parts')).toBeVisible();
  });
});

test.describe('pressing', () => {
  const look = (target: Locator) => target.evaluate((element) => {
    const read = (node: Element) => {
      const style = getComputedStyle(node);
      return [style.backgroundColor, style.filter, style.transform, style.opacity].join(' ');
    };
    return [read(element), ...[...element.children].map(read)].join(' | ');
  });

  async function pressed(page: Page, target: Locator) {
    await target.scrollIntoViewIfNeeded();
    const rest = await look(target);
    const { x, y, width, height } = await box(target);
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.waitForTimeout(100);
    const down = await look(target);
    await page.mouse.move(1, 300);
    await page.mouse.up();
    expect(down, await target.textContent() ?? '').not.toBe(rest);
    expect(await target.evaluate((element) => getComputedStyle(element).getPropertyValue('-webkit-tap-highlight-color')))
      .toBe('rgba(0, 0, 0, 0)');
  }

  test('everything tappable answers, without the grey flash', async ({ page }) => {
    await page.goto(`${PARTS}/extras`);
    for (const name of ['Save', 'Raise', 'Finish', 'Quiet one', 'Primary one', 'Back']) {
      await pressed(page, button(page, name));
    }
    await page.goto(`${PARTS}/main`);
    await pressed(page, button(page, 'Settings'));
    for (const link of await page.getByRole('navigation').getByRole('link').all()) await pressed(page, link);
  });

  test('the navigation’s targets are 8 px apart', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    const links = page.getByRole('navigation').getByRole('link');
    const [first, second] = [await box(links.nth(0)), await box(links.nth(1))];
    expect(second.x - (first.x + first.width)).toBeGreaterThanOrEqual(8);
  });
});

test.describe('long pages', () => {
  const inTopBar = async (page: Page, target: Locator) => {
    await expect(target).toHaveCount(1);
    const { y, height } = await box(target);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y + height).toBeLessThanOrEqual(72);
  };

  test('a slim bar with the title, back and actions stays at the top', async ({ page }) => {
    await page.goto(`${PARTS}/long`);
    const bar = page.locator('[data-bar]');
    await expect(bar).not.toHaveAttribute('data-collapsed');
    const before = await box(page.getByRole('button', { name: 'Item 10' }));
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(bar).toHaveAttribute('data-collapsed');
    await expect(bar.getByText('Long list')).toBeVisible();
    await inTopBar(page, button(page, 'Back'));
    await inTopBar(page, button(page, 'Add item'));
    // Nothing under her finger moved when the bar changed.
    expect((await box(page.getByRole('button', { name: 'Item 10' }))).y).toBeCloseTo(before.y - 600, 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar).not.toHaveAttribute('data-collapsed');
    await expect(button(page, 'Add item')).toHaveCount(1);
  });

  test('on a main page it keeps the action and Settings', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    await page.evaluate(() => window.scrollTo(0, 600));
    await inTopBar(page, button(page, 'Add item'));
    await inTopBar(page, button(page, 'Settings'));
    await expect(page.locator('[data-bar]').getByText('Main list')).toBeVisible();
  });

  for (const [how, back] of [
    ['the phone’s back', (page: Page) => page.goBack()],
    ['the back button', (page: Page) => button(page, 'Back').click()],
  ] as const) {
    test(`going back with ${how} finds the list where she left it`, async ({ page }) => {
      await page.goto(PARTS);
      await page.goto(`${PARTS}/main`);
      await page.evaluate(() => window.scrollTo(0, 700));
      await page.getByRole('button', { name: 'Item 15', exact: true }).click();
      await expect(h1(page, 'Done')).toBeVisible();
      await expect.poll(() => scrollY(page)).toBe(0);
      await back(page);
      await expect(h1(page, 'Main list')).toBeVisible();
      await expect.poll(() => scrollY(page)).toBe(700);
    });
  }

  test('a sheet opening and closing doesn’t move the page', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    await page.evaluate(() => window.scrollTo(0, 700));
    await button(page, 'Add item').click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => scrollY(page)).toBe(700);
  });
});

test.describe('moving between screens', () => {
  /** Notes each view transition and its direction. */
  const watch = (page: Page) => page.addInitScript(() => {
    const moves: string[] = [];
    Object.assign(window, { moves });
    const native = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: () => void) => {
      moves.push(document.documentElement.dataset.direction ?? '');
      return native(update);
    }) as typeof document.startViewTransition;
  });
  const moves = (page: Page) => page.evaluate(() => (window as unknown as { moves: string[] }).moves);

  async function thereAndBack(page: Page) {
    await page.goto(PARTS);
    await button(page, 'Go to parts').click();
    await expect(h1(page, 'Parts')).toBeVisible();
    await page.goBack();
    await expect(h1(page, 'Start')).toBeVisible();
  }

  test('opening goes forward and back goes back', async ({ page }) => {
    await watch(page);
    await thereAndBack(page);
    expect(await moves(page)).toEqual(['forward', 'back']);
  });

  test('with reduced motion, screens change at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await watch(page);
    await thereAndBack(page);
    expect(await moves(page)).toEqual([]);
  });

  test('a browser without view transitions just changes the screen', async ({ page }) => {
    await page.addInitScript(() => { Object.assign(document, { startViewTransition: undefined }); });
    await thereAndBack(page);
  });
});

test.describe('typing numbers', () => {
  const selected = (field: Locator) => field.evaluate((input: HTMLInputElement) =>
    input.value.slice(input.selectionStart!, input.selectionEnd!));

  test('a tap selects the number, and Enter moves on', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    const last = page.getByLabel('Last');
    await expect(last).toHaveAttribute('enterkeyhint', 'next');
    await last.tap();
    await expect.poll(() => selected(last)).toBe('5');
    await last.press('Enter');
    expect(await log(page)).toContain('enter');
  });

  // Android shrinks the page when the keyboard opens (interactive-widget=resizes-content).
  test('the field she is typing in stays above the keyboard', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    const last = page.getByLabel('Last');
    // At the very bottom of the screen, just above the navigation.
    await last.evaluate((input) => input.scrollIntoView({ block: 'end' }));
    await last.tap();
    await page.setViewportSize({ width: 390, height: 440 });
    await expect.poll(async () => {
      const field = await box(last);
      const nav = await box(page.getByRole('navigation'));
      return field.y >= 56 && field.y + field.height <= nav.y;
    }).toBe(true);
  });

  test('also inside a sheet', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    await button(page, 'Add item').click();
    const field = page.getByLabel('Field 6');
    await field.tap();
    await page.setViewportSize({ width: 390, height: 440 });
    await expect.poll(async () => {
      const found = await box(field);
      return found.y >= 0 && found.y + found.height <= 440;
    }).toBe(true);
  });

  test('the app asks Android to shrink the page for the keyboard', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /interactive-widget=resizes-content/);
  });
});

test.describe('amounts', () => {
  const amount = (page: Page) => page.locator('[data-amount]');
  const onScreen = (page: Page) => amount(page).locator('[data-text]').getAttribute('data-text');
  // Money is written with a space that doesn't break.
  const eur = (text: string) => text.replace(' ', '\u00a0');

  test.beforeEach(async ({ page }) => {
    await page.clock.install();
    await page.goto(`${PARTS}/extras`);
    await expect(amount(page)).toBeVisible();
  });

  test('it counts to the new value in 200 ms, and says only that', async ({ page }) => {
    await button(page, 'Raise').click();
    // The text of the page, which a screen reader reads, is the new value at once.
    await expect(amount(page)).toHaveText(eur('1234,50 €'));
    await page.clock.runFor(80);
    const part = await onScreen(page);
    expect(part).not.toBe(eur('9,99 €'));
    expect(part).not.toBe(eur('1234,50 €'));
    const during = await box(amount(page));
    await page.clock.runFor(300);
    expect(await onScreen(page)).toBe(eur('1234,50 €'));
    // The width was set once, so nothing beside it kept moving.
    expect((await box(amount(page))).width).toBeCloseTo(during.width, 0);
    expect((await box(amount(page))).x).toBeCloseTo(during.x, 0);
  });

  test('a shorter value keeps the room until it has arrived', async ({ page }) => {
    await button(page, 'Raise').click();
    await page.clock.runFor(300);
    const wide = (await box(amount(page))).width;
    await button(page, 'Lower').click();
    await page.clock.runFor(80);
    expect((await box(amount(page))).width).toBeCloseTo(wide, 0);
    await page.clock.runFor(300);
    expect(await onScreen(page)).toBe(eur('2,00 €'));
    expect((await box(amount(page))).width).toBeLessThan(wide);
  });

  test('with reduced motion it just changes', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button(page, 'Raise').click();
    await expect.poll(() => onScreen(page)).toBe(eur('1234,50 €'));
  });
});

test('busy blocks a second tap at once, and says so only after 400 ms', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${PARTS}/extras`);
  const save = page.getByRole('button', { name: /^(Save|Saving…)$/ });
  const { width } = await box(save);
  await save.click();
  await expect(save).toBeDisabled();
  await save.click({ force: true });
  await page.clock.runFor(300);
  await expect(save).toHaveAccessibleName('Save');
  await expect(save).toHaveCSS('opacity', '1');
  await page.clock.runFor(200);
  await expect(save).toHaveAccessibleName('Saving…');
  expect((await box(save)).width).toBeGreaterThanOrEqual(width);
  expect(await log(page)).toEqual(['save']);
  await button(page, 'Finish').click();
  await expect(save).toHaveAccessibleName('Save');
  await expect(save).toBeEnabled();
});
