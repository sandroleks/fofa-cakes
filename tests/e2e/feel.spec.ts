// How the shared parts feel under a thumb: dragging, pressing, scrolling, typing, moving.
import type { Locator, Page } from '@playwright/test';
import { arrived, expect, needsChromium, test } from './session';

const PARTS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 1}`;

const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const depth = (page: Page) => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
/** Scrolls, waiting for the page to be drawn and long enough. */
const scrollTo = (page: Page, top: number) => expect.poll(() => page.evaluate((at) => {
  window.scrollTo(0, at);
  return window.scrollY;
}, top)).toBe(top);
const box = async (target: Locator) => (await target.boundingBox())!;

/**
 * Presses what is on the glass, as a finger does, and says where the page was. Not `click()`: that
 * scrolls to its target first. While the slim bar is still on its way up, the only "Add item" is the
 * one in the header, far above, and Playwright then takes the page back to the top.
 */
async function clickFrom(page: Page, target: Locator): Promise<number> {
  const middle = async () => {
    const { x, y, width, height } = await box(target);
    return [x + width / 2, y + height / 2] as const;
  };
  await expect.poll(async () => {
    const [, y] = await middle();
    return y > 0 && y < page.viewportSize()!.height;
  }).toBe(true);
  const at = await scrollY(page);
  // Not at the top, or finding it again would prove nothing.
  expect(at).toBeGreaterThan(100);
  await page.mouse.click(...await middle());
  return at;
}
const log = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);

/** A real touch drag, straight down from the middle of `target`. */
async function drag(page: Page, target: Locator, distance: number, { steps, pause }: { steps: number; pause: number }, lift = true) {
  const from = await box(target);
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  needsChromium(page);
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
    await arrived(page);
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
      await expect(handle(page)).toBeVisible();
      await arrived(page);
    }
  });

  test('a second finger changes nothing', async ({ page }) => {
    const before = await box(panel(page));
    const grip = await box(handle(page));
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    const first = (dy: number) => ({ x, y: y + dy, id: 1 });
    const second = (dy: number) => ({ x: x + 30, y: y + dy, id: 2 });
    needsChromium(page);
    const touch = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    const moved = async () => Math.round((await box(panel(page))).y - before.y);

    await send('touchStart', [first(0)]);
    await send('touchMove', [first(40)]);
    await expect.poll(moved).toBe(40);
    // It lands on the title bar, where that is now.
    await send('touchStart', [first(40), second(40)]);
    await send('touchMove', [first(40), second(300)]);
    await page.waitForTimeout(100);
    expect(await moved()).toBe(40);
    // Lifting the second neither lets go nor closes.
    await send('touchEnd', [second(300)]);
    await page.waitForTimeout(400);
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await moved()).toBe(40);
    await send('touchMove', [first(60)]);
    await expect.poll(moved).toBe(60);
    await send('touchEnd', []);
    await expect.poll(moved).toBe(0);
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
    await scrollTo(page, 600);
    await expect(bar).toHaveAttribute('data-collapsed');
    await expect(bar.getByText('Long list')).toBeVisible();
    await inTopBar(page, button(page, 'Back'));
    await inTopBar(page, button(page, 'Add item'));
    // Nothing under her finger moved when the bar changed.
    expect((await box(page.getByRole('button', { name: 'Item 10' }))).y).toBeCloseTo(before.y - 600, 0);
    await scrollTo(page, 0);
    await expect(bar).not.toHaveAttribute('data-collapsed');
    await expect(button(page, 'Add item')).toHaveCount(1);
  });

  test('when the browser reports two moments at once, the newest counts', async ({ page }) => {
    // As it does on a busy phone: the title was in sight, and is gone, in one call.
    await page.addInitScript(() => {
      const Native = window.IntersectionObserver;
      window.IntersectionObserver = class extends Native {
        constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
          let last: IntersectionObserverEntry | undefined;
          super((entries, observer) => {
            const all = last ? [last, ...entries] : entries;
            last = entries.at(-1);
            callback(all, observer);
          }, options);
        }
      };
    });
    await page.goto(`${PARTS}/main`);
    await scrollTo(page, 700);
    await expect(page.locator('[data-bar][data-collapsed]')).toBeVisible();
    await scrollTo(page, 0);
    await expect(page.locator('[data-bar][data-collapsed]')).toHaveCount(0);
  });

  test('on a main page it keeps the action and Settings', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    await scrollTo(page, 600);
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
      await scrollTo(page, 700);
      const left = await clickFrom(page, page.getByRole('button', { name: 'Item 20', exact: true }));
      await expect(h1(page, 'Done')).toBeVisible();
      await expect.poll(() => scrollY(page)).toBe(0);
      await back(page);
      await expect(h1(page, 'Main list')).toBeVisible();
      await expect.poll(() => scrollY(page)).toBe(left);
    });
  }

  const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name });
  const entries = (page: Page) => page.evaluate(() => history.length);

  test('each tab is found where she left it', async ({ page }) => {
    await page.goto(`${PARTS}/pantry`);
    await scrollTo(page, 500);
    await tab(page, 'Menu').click();
    await expect(h1(page, 'Menu list')).toBeVisible();
    await expect.poll(() => scrollY(page)).toBe(0);
    await scrollTo(page, 300);
    await tab(page, 'Pantry').click();
    await expect(h1(page, 'Pantry list')).toBeVisible();
    await expect.poll(() => scrollY(page)).toBe(500);
    await tab(page, 'Menu').click();
    await expect.poll(() => scrollY(page)).toBe(300);
  });

  test('a tab left for another screen is also found again', async ({ page }) => {
    await page.goto(`${PARTS}/pantry`);
    await scrollTo(page, 500);
    const left = await clickFrom(page, page.getByRole('button', { name: 'Item 12', exact: true }));
    await expect(h1(page, 'Done')).toBeVisible();
    await page.goBack();
    await expect.poll(() => scrollY(page)).toBe(left);
    await tab(page, 'Menu').click();
    await tab(page, 'Pantry').click();
    await expect.poll(() => scrollY(page)).toBe(left);
  });

  test('the current tab goes smoothly to the top, and adds nothing', async ({ page }) => {
    await page.goto(PARTS);
    await page.goto(`${PARTS}/pantry`);
    await scrollTo(page, 700);
    const before = await entries(page);
    await page.evaluate(() => {
      const seen: number[] = [];
      Object.assign(window, { seen });
      window.addEventListener('scroll', () => seen.push(window.scrollY));
    });
    await tab(page, 'Pantry').click();
    await expect.poll(() => scrollY(page)).toBe(0);
    // It passed through places on the way.
    const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    expect(seen.filter((at) => at > 0 && at < 700).length).toBeGreaterThan(1);
    expect(await entries(page)).toBe(before);
    await page.goBack();
    await expect(h1(page, 'Start')).toBeVisible();
  });

  test('opening the page she is on goes to the top, without a step or a transition', async ({ page }) => {
    await page.addInitScript(() => {
      const native = document.startViewTransition.bind(document);
      document.startViewTransition = ((update: () => void) => {
        Object.assign(window, { moved: true });
        return native(update);
      }) as typeof document.startViewTransition;
    });
    await page.goto(`${PARTS}/long`);
    const before = await entries(page);
    await page.getByRole('button', { name: 'Open this page', exact: true }).click();
    await expect.poll(() => scrollY(page)).toBe(0);
    expect(await entries(page)).toBe(before);
    expect(await page.evaluate(() => 'moved' in window)).toBe(false);

    // From inside a sheet: it closes, and leaves no step.
    await scrollTo(page, 600);
    await button(page, 'Add item').click();
    await button(page, 'Open this page from here').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => scrollY(page)).toBe(0);
    await expect.poll(() => depth(page)).toBe(0);
  });

  test('a sheet opening and closing doesn’t move the page', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    await scrollTo(page, 700);
    const place = await clickFrom(page, button(page, 'Add item'));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => scrollY(page)).toBe(place);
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

  // That nothing travels is checked in motion.spec.
  test('with reduced motion, no part of a screen moves by itself', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const parts = new Set<string>();
      Object.assign(window, { parts });
      const look = () => {
        for (const { effect } of document.getAnimations()) {
          const { pseudoElement } = effect as KeyframeEffect;
          if (pseudoElement) parts.add(pseudoElement);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await thereAndBack(page);
    const parts = await page.evaluate(() => [...(window as unknown as { parts: Set<string> }).parts]);
    expect(parts.filter((part) => !part.endsWith('(root)'))).toEqual([]);
  });

  test('when the back gesture has already animated, the screen just changes', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { get: () => true });
    });
    await watch(page);
    await thereAndBack(page);
    expect(await moves(page)).toEqual(['forward']);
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
      // The navigation is out of the way by now.
      return field.y >= 56 && field.y + field.height <= 440;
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

test.describe('the navigation while she types', () => {
  const nav = (page: Page) => page.locator('nav');
  const keyboard = (page: Page, open: boolean) => page.setViewportSize({ width: 390, height: open ? 500 : 844 });

  test.beforeEach(async ({ page }) => { await page.goto(`${PARTS}/main`); });

  for (const label of ['Last', 'Notes']) {
    test(`it is away while the keyboard is open for “${label}”, and nothing jumps`, async ({ page }) => {
      const field = page.getByLabel(label);
      await field.evaluate((input) => input.scrollIntoView({ block: 'center' }));
      await field.tap();
      // A field alone, without a keyboard, changes nothing.
      await expect(nav(page)).toBeVisible();
      const at = await scrollY(page);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await keyboard(page, true);
      await expect(nav(page)).toBeHidden();
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
      // Android can close the keyboard and leave the field focused.
      await keyboard(page, false);
      await expect(field).toBeFocused();
      await expect(nav(page)).toBeVisible();
      expect(await scrollY(page)).toBe(at);
    });
  }

  test('it comes back when she leaves the field', async ({ page }) => {
    const field = page.getByLabel('Last');
    await field.tap();
    await keyboard(page, true);
    await expect(nav(page)).toBeHidden();
    await field.blur();
    await expect(nav(page)).toBeVisible();
  });

  for (const label of ['Gluten free', 'Photo']) {
    test(`“${label}” doesn’t count as typing`, async ({ page }) => {
      await page.getByLabel(label).focus();
      await keyboard(page, true);
      await page.waitForTimeout(150);
      await expect(nav(page)).toBeVisible();
    });
  }

  /** A finger, down and up as two events, so that something can happen between them. */
  async function finger(page: Page, x: number, y: number) {
    needsChromium(page);
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    return async (type: 'touchEnd' | 'touchCancel' = 'touchEnd') => {
      await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [] });
    };
  }

  /** Typing, with a button where the navigation would be. */
  async function typingOverTheStrip(page: Page) {
    await page.getByLabel('Notes').tap();
    await keyboard(page, true);
    await expect(nav(page)).toBeHidden();
    const target = page.getByRole('button', { name: 'Item 20', exact: true });
    await scrollTo(page, Math.round((await box(target)).y + await scrollY(page)) - 440);
    const found = await box(target);
    return { x: found.x + found.width / 2, y: found.y + found.height / 2 };
  }

  test('a tap at the bottom while typing reaches what she tapped', async ({ page }) => {
    const { x, y } = await typingOverTheStrip(page);
    const lift = await finger(page, x, y);
    await page.waitForTimeout(80);
    await lift();
    await expect(h1(page, 'Done')).toBeVisible();
    await expect(page).toHaveURL(`${PARTS}/done`);
  });

  test('it doesn’t appear while a finger is down, even when the keyboard goes', async ({ page }) => {
    const { y } = await typingOverTheStrip(page);
    // Beside the items, so that lifting opens nothing.
    const lift = await finger(page, 300, y);
    await page.getByLabel('Notes').blur();
    await keyboard(page, false);
    // Longer than it waits for the keyboard.
    await page.waitForTimeout(1300);
    await expect(nav(page)).toBeHidden();
    await lift();
    await expect(nav(page)).toBeVisible();
  });

  test('after she leaves the field it waits for the keyboard to go', async ({ page }) => {
    const field = page.getByLabel('Last');
    await field.tap();
    await keyboard(page, true);
    await expect(nav(page)).toBeHidden();
    await field.blur();
    await page.waitForTimeout(150);
    await expect(nav(page)).toBeHidden();
    await keyboard(page, false);
    await expect(nav(page)).toBeVisible({ timeout: 500 });
  });

  for (const end of ['touchEnd', 'touchCancel'] as const) {
    test(`it never stays away for good: no keyboard signal, and ${end}`, async ({ page }) => {
      const field = page.getByLabel('Last');
      await field.tap();
      await keyboard(page, true);
      await expect(nav(page)).toBeHidden();
      const lift = await finger(page, 200, 20);
      await field.blur();
      await lift(end);
      // The window stays short, as if the keyboard had never been the reason.
      await expect(nav(page)).toBeVisible({ timeout: 3000 });
    });
  }

  test('from 1024 px it always stays', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByLabel('Last').focus();
    await page.setViewportSize({ width: 1280, height: 440 });
    await page.waitForTimeout(150);
    await expect(nav(page)).toBeVisible();
  });
});

test.describe('a short window on a computer', () => {
  test.use({ hasTouch: false, isMobile: false });

  test('keeps the navigation: there is no on-screen keyboard', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    await page.getByLabel('Last').focus();
    await page.setViewportSize({ width: 390, height: 500 });
    await page.waitForTimeout(150);
    await expect(page.locator('nav')).toBeVisible();
  });
});

test.describe('the slim bar’s actions', () => {
  const bar = (page: Page) => page.locator('[data-bar]');

  for (const path of ['long', 'main']) {
    test(`on /${path} they have as much room above as below`, async ({ page }) => {
      await page.goto(`${PARTS}/${path}`);
      await scrollTo(page, 600);
      await expect(bar(page)).toHaveAttribute('data-collapsed');
      const action = await box(button(page, 'Add item'));
      expect(action.height).toBe(44);
      const bottom = await bar(page).evaluate((element) =>
        element.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(element, '::after').height) || 0));
      expect(bottom - (action.y + action.height)).toBeCloseTo(action.y, 0);
    });
  }

  test('keyboard focus stays on Settings, and never jumps to an action', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    const settings = button(page, 'Settings');
    await settings.focus();
    for (const top of [600, 0, 600]) {
      await scrollTo(page, top);
      if (top) await expect(bar(page)).toHaveAttribute('data-collapsed');
      else await expect(bar(page)).not.toHaveAttribute('data-collapsed');
      await expect(settings).toBeFocused();
    }
  });

  test('keyboard focus stays on an action while the bar comes and goes', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    const add = button(page, 'Add item');
    await add.focus();
    for (const top of [600, 0, 600, 0]) {
      await scrollTo(page, top);
      if (top) await expect(bar(page)).toHaveAttribute('data-collapsed');
      else await expect(bar(page)).not.toHaveAttribute('data-collapsed');
      await expect(add).toBeFocused();
      expect(await scrollY(page)).toBe(top);
    }
  });
});

test('a line under a sheet’s title shows that there is more above', async ({ page }) => {
  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 500 }]) {
    await page.setViewportSize(size);
    await page.goto(`${PARTS}/long`);
    await button(page, 'Add item').click();
    const grip = page.getByRole('dialog').locator('[data-handle]').locator('..');
    const body = grip.locator('+ div');
    await expect(grip).toHaveCSS('box-shadow', 'none');
    await body.evaluate((element) => element.scrollTo(0, 100));
    await expect(grip).not.toHaveCSS('box-shadow', 'none');
    await body.evaluate((element) => element.scrollTo(0, 0));
    await expect(grip).toHaveCSS('box-shadow', 'none');
  }
});

test('a long message at twice the text size covers no title and no button of a sheet', async ({ page }) => {
  await page.goto(`${PARTS}/long`);
  // As Android's text size setting does.
  await page.addStyleTag({
    content: 'body { font-size: 34px } h2 { font-size: 40px !important } button { font-size: 34px !important }',
  });
  await button(page, 'Add item').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await arrived(page);
  await button(page, 'Long message').click();
  const toast = await box(dialog.getByText('Your change to the price').locator('..'));
  expect(toast.y).toBeGreaterThanOrEqual(0);
  for (const part of [dialog.getByRole('heading'), button(page, 'Close'), dialog.locator('[data-panel]')]) {
    await expect.poll(async () => (await box(part)).y).toBeGreaterThanOrEqual(toast.y + toast.height);
  }
  const panel = await box(dialog.locator('[data-panel]'));
  expect(panel.y + panel.height).toBeLessThanOrEqual(844);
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
    // Widths are compared, and another font has others.
    await page.evaluate(() => document.fonts.ready);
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
  // Stopped, so that the time the taps take on a busy computer doesn't count.
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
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
