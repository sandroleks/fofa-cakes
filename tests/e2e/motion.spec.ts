// How things move, in Chromium and in WebKit: what runs is read from the browser itself, never
// guessed from waiting. The rules are in docs of the owner's workspace; the times are in tokens.css.
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './session';

const PARTS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 1}`;

const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page, name: string) => page.getByRole('main').getByRole('link').filter({ hasText: name });
const box = async (target: Locator) => (await target.boundingBox())!;
const middle = async (target: Locator) => {
  const { x, y, width, height } = await box(target);
  return [x + width / 2, y + height / 2] as const;
};

interface Running { name: string; pseudo: string; target: string; duration: number; delay: number; moves: boolean }

/** Every movement that begins from now on is stopped in its first frame, until `go`. */
async function hold(page: Page) {
  await page.evaluate(() => {
    const held = new Set<Animation>();
    const state = { holding: true, held };
    Object.assign(window, { state });
    const look = () => {
      if (!state.holding) return;
      for (const animation of document.getAnimations()) {
        if (held.has(animation) || animation.playState === 'finished') continue;
        animation.pause();
        held.add(animation);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  const held = () => page.evaluate((): Running[] => {
    // `to: none` and an unmoved matrix are the same place.
    const still = (transform: unknown) => {
      if (transform === undefined || transform === 'none') return true;
      try { return new DOMMatrix(String(transform)).isIdentity; } catch { return false; }
    };
    return [...(window as unknown as { state: { held: Set<Animation> } }).state.held].map((animation) => {
    const effect = animation.effect as KeyframeEffect;
    const { duration, delay } = effect.getTiming();
    return {
      name: (animation as CSSAnimation).animationName ?? (animation as CSSTransition).transitionProperty ?? animation.id,
      pseudo: effect.pseudoElement ?? '', target: effect.target?.getAttribute('class') ?? '',
      duration: Number(duration), delay: Number(delay),
      moves: !effect.getKeyframes().every(({ transform }) => still(transform)),
    };
    });
  });
  return {
    held,
    /** Waits until something is held. */
    begun: async () => {
      await expect.poll(async () => (await held()).length).toBeGreaterThan(0);
      return held();
    },
    go: () => page.evaluate(() => {
      const { state } = window as unknown as { state: { holding: boolean; held: Set<Animation> } };
      state.holding = false;
      state.held.forEach((animation) => { if (animation.playState === 'paused') animation.finish(); });
    }),
  };
}
const running = (page: Page) => page.evaluate(() => document.getAnimations().length);

test.describe('a tap while a screen changes', () => {
  test('counts on the new screen, and ends the movement', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await expect(card(page, 'Lemon cake')).toBeVisible();
    const movement = await hold(page);
    await card(page, 'Lemon cake').tap();
    await movement.begun();
    // Where the back button of the new screen is.
    await page.touchscreen.tap(34, 32);
    await expect(h1(page, 'Cards')).toBeVisible();
    await expect(page).toHaveURL(/\/cards$/);
  });

  test('a double tap on a card only opens it', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await expect(card(page, 'Tiramisu')).toBeVisible();
    const clicks = await page.evaluateHandle(() => {
      const seen: string[] = [];
      window.addEventListener('click', (event) => seen.push((event.target as Element).tagName));
      return seen;
    });
    const [x, y] = await middle(card(page, 'Tiramisu'));
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await expect(h1(page, 'Tiramisu')).toBeVisible();
    await expect.poll(() => running(page)).toBe(0);
    expect(await clicks.jsonValue()).toHaveLength(1);
    await expect(page.locator('input:focus')).toHaveCount(0);
  });

  test('two taps on Back go back twice', async ({ page }) => {
    await page.goto(PARTS);
    await button(page, 'Go to parts').tap();
    await button(page, 'Open sheet').tap();
    await button(page, 'Leave').tap();
    await expect(h1(page, 'Done')).toBeVisible();
    await expect.poll(() => running(page)).toBe(0);
    const movement = await hold(page);
    await button(page, 'Back').tap();
    await movement.begun();
    await page.touchscreen.tap(...await middle(button(page, 'Back')));
    await expect(h1(page, 'Start')).toBeVisible();
  });
});

test.describe('going to a screen', () => {
  const direction = (page: Page) => page.evaluate(() => document.documentElement.dataset.direction);

  test('the browser’s forward moves forward, and finds the screen as she left it', async ({ page }) => {
    await page.goto(PARTS);
    await button(page, 'Go to parts').tap();
    await expect(h1(page, 'Parts')).toBeVisible();
    await expect.poll(async () => {
      await page.evaluate(() => window.scrollTo(0, 80));
      return page.evaluate(() => window.scrollY);
    }).toBe(80);
    await page.goBack();
    await expect(h1(page, 'Start')).toBeVisible();
    expect(await direction(page)).toBe('back');
    await page.goForward();
    await expect(h1(page, 'Parts')).toBeVisible();
    expect(await direction(page)).toBe('forward');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(80);
    // Also after a reload in between.
    await page.reload();
    await page.goBack();
    await expect(h1(page, 'Start')).toBeVisible();
    expect(await direction(page)).toBe('back');
  });

  test('takes 300 ms, and back 200 ms, all parts together', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await expect(card(page, 'Lemon cake')).toBeVisible();
    const longest = (all: Running[]) => Math.max(...all.map(({ duration, delay }) => duration + delay));
    let movement = await hold(page);
    await card(page, 'Lemon cake').tap();
    const there = await movement.begun();
    expect(longest(there)).toBe(300);
    expect(there.map(({ pseudo }) => pseudo)).toContain('::view-transition-group(bakes-picture)');
    await movement.go();
    await expect.poll(() => running(page)).toBe(0);
    movement = await hold(page);
    await button(page, 'Back').tap();
    expect(longest(await movement.begun())).toBe(200);
    await movement.go();
  });

  test('a picture without a partner goes with its page', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await card(page, 'Lemon cake').tap();
    await expect(h1(page, 'Lemon cake')).toBeVisible();
    await expect.poll(() => running(page)).toBe(0);
    await page.goBack();
    await expect(h1(page, 'Cards')).toBeVisible();
    await expect.poll(() => running(page)).toBe(0);
    const movement = await hold(page);
    // The card she opened last still has the names, and the next screen has no picture.
    await page.getByRole('link', { name: 'Add card' }).tap();
    const all = await movement.begun();
    const old = (part: string) => all.filter(({ pseudo }) => pseudo === `::view-transition-old(${part})`)
      .map(({ name, duration, delay }) => ({ name, duration, delay }));
    expect(old('bakes-picture').length).toBeGreaterThan(0);
    for (const part of ['bakes-picture', 'bakes-tint', 'bakes-title']) expect(old(part), part).toEqual(old('root'));
    await movement.go();
  });

  test('with reduced motion it fades in 100 ms, and nothing travels', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${PARTS}/cards`);
    await expect(card(page, 'Lemon cake')).toBeVisible();
    const movement = await hold(page);
    await card(page, 'Lemon cake').tap();
    const all = await movement.begun();
    expect(all.filter(({ moves }) => moves)).toEqual([]);
    expect(Math.max(...all.map(({ duration, delay }) => duration + delay))).toBe(100);
    expect(all.filter(({ pseudo }) => pseudo.includes('bakes'))).toEqual([]);
    await movement.go();
    await expect(h1(page, 'Lemon cake')).toBeVisible();
  });
});

/**
 * A finger, by the page's own events: the engines' real touches can't be sent the same way in both.
 * It goes to whatever holds the pointer, as in a browser.
 */
async function finger(page: Page, target: Locator, by: readonly [x: number, y: number][], { lift = true, pause = 16 } = {}) {
  const [x, y] = await middle(target);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const [dx, dy] of by) {
    await page.mouse.move(x + dx, y + dy);
    await page.waitForTimeout(pause);
  }
  if (lift) await page.mouse.up();
}
const steps = (dx: number, dy: number, count = 8) =>
  Array.from({ length: count }, (_, i) => [(dx * (i + 1)) / count, (dy * (i + 1)) / count] as [number, number]);

test.describe('messages', () => {
  /** What she can read and press: not the copy that is on its way out. */
  const message = (page: Page, text: string) => page.getByRole('status').getByText(text, { exact: true });
  const toast = (page: Page, text: string) => message(page, text).locator('..');

  test.beforeEach(async ({ page }) => {
    await page.goto(`${PARTS}/parts`);
    await expect(button(page, 'Page undo')).toBeVisible();
  });

  test('one rises to its place in 200 ms, and only fades when it goes', async ({ page }) => {
    let movement = await hold(page);
    await button(page, 'Page plain').tap();
    const comes = (await movement.begun()).filter(({ target }) => target.includes('toast'));
    expect(comes.filter(({ moves }) => moves).map(({ duration }) => duration)).toEqual([200]);
    expect(comes.filter(({ moves }) => !moves).map(({ duration }) => duration)).toEqual([100]);
    await movement.go();
    await expect.poll(() => running(page)).toBe(0);
    await button(page, 'Page undo').tap();
    await expect(message(page, 'Deleted')).toBeVisible();
    await expect.poll(() => running(page)).toBe(0);
    movement = await hold(page);
    await button(page, 'Undo').tap();
    const goes = (await movement.begun()).filter(({ target }) => target.includes('toast'));
    expect(goes.map(({ duration, moves }) => [duration, moves])).toEqual([[100, false]]);
    // Undo has run, and nothing of the message can be used or heard any more.
    expect(await page.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual(['undo']);
    await expect(button(page, 'Undo')).toHaveCount(0);
    await expect(message(page, 'Deleted')).toHaveCount(0);
    await movement.go();
    await expect(page.getByText('Deleted', { exact: true })).toHaveCount(0);
  });

  test('Undo counts while the message is still rising', async ({ page }) => {
    const movement = await hold(page);
    await button(page, 'Page undo').tap();
    await movement.begun();
    await button(page, 'Undo').tap({ force: true });
    expect(await page.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual(['undo']);
    await movement.go();
  });

  for (const [side, way] of [['left', -1], ['right', 1]] as const) {
    test(`it can be swiped away to the ${side}`, async ({ page }) => {
      await button(page, 'Page undo').tap();
      await expect.poll(() => running(page)).toBe(0);
      const before = await box(toast(page, 'Deleted'));
      await finger(page, message(page, 'Deleted'), steps(way * 60, 0), { lift: false });
      expect((await box(toast(page, 'Deleted'))).x - before.x).toBeCloseTo(way * 60, 0);
      await page.mouse.move(before.x + before.width / 2 + way * 220, before.y + 20, { steps: 4 });
      await page.mouse.up();
      await expect(message(page, 'Deleted')).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual([]);
    });
  }

  test('a short pull lets it back, and Undo isn’t pressed by it', async ({ page }) => {
    await button(page, 'Page undo').tap();
    await expect.poll(() => running(page)).toBe(0);
    const before = await box(toast(page, 'Deleted'));
    await finger(page, button(page, 'Undo'), steps(-40, 0), { pause: 40 });
    await expect.poll(async () => (await box(toast(page, 'Deleted'))).x).toBeCloseTo(before.x, 0);
    await expect(message(page, 'Deleted')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual([]);
    await button(page, 'Undo').tap();
    expect(await page.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual(['undo']);
  });

  test('one that moves into a panel doesn’t come again', async ({ page }) => {
    await button(page, 'Page undo').tap();
    await expect.poll(() => running(page)).toBe(0);
    const movement = await hold(page);
    await button(page, 'Open sheet').tap();
    await expect(page.getByRole('dialog').getByText('Deleted', { exact: true })).toBeVisible();
    expect((await movement.begun()).filter(({ target }) => target.includes('toast'))).toEqual([]);
    await movement.go();
  });

  test('with reduced motion it only fades', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const movement = await hold(page);
    await button(page, 'Page plain').tap();
    const all = (await movement.begun()).filter(({ target }) => target.includes('toast'));
    expect(all.filter(({ moves, duration }) => moves && duration > 0)).toEqual([]);
    expect(all.map(({ duration }) => duration)).toContain(100);
    await movement.go();
  });
});
