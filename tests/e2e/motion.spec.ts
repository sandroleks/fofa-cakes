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
  const held = () => page.evaluate((): Running[] => [...(window as unknown as { state: { held: Set<Animation> } }).state.held].map((animation) => {
    const effect = animation.effect as KeyframeEffect;
    const { duration, delay } = effect.getTiming();
    return {
      name: (animation as CSSAnimation).animationName ?? (animation as CSSTransition).transitionProperty ?? animation.id,
      pseudo: effect.pseudoElement ?? '', target: effect.target?.getAttribute('class') ?? '',
      duration: Number(duration), delay: Number(delay),
      moves: effect.getKeyframes().some(({ transform }) => transform !== undefined && transform !== 'none'),
    };
  }));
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
