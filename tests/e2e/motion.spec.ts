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
