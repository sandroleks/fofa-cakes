// How things move, in Chromium and in WebKit: what runs is read from the browser itself, never
// guessed from waiting. The rules are in docs of the owner's workspace; the times are in tokens.css.
import type { Locator, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { imitateSafari, keyboard } from './safari';
import { arrived, expect, seed, test } from './session';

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

/** Every movement that begins from now on is stopped where it begins, until `go`. */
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
        animation.currentTime = 0;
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
      name: (animation as CSSAnimation).animationName ?? (animation as CSSTransition).transitionProperty
        ?? (effect.target?.closest('main') && !effect.target.closest('[popover]') ? 'row' : 'script'),
      pseudo: effect.pseudoElement ?? '', target: effect.target?.getAttribute('class') ?? '',
      duration: Number(duration), delay: Number(delay),
      moves: !effect.getKeyframes().every(({ transform }) => still(transform)),
    };
    });
  });
  return {
    held,
    /** Waits until something is held, and says what. The colour of a press can come first. */
    begun: async (what: (one: Running) => boolean = () => true) => {
      await expect.poll(async () => (await held()).some(what)).toBe(true);
      return (await held()).filter(({ name }) => name !== 'filter');
    },
    go: () => page.evaluate(() => {
      const { state } = window as unknown as { state: { holding: boolean; held: Set<Animation> } };
      state.holding = false;
      state.held.forEach((animation) => { if (animation.playState === 'paused') animation.finish(); });
    }),
  };
}
const ofScreens = ({ pseudo }: Running) => pseudo.startsWith('::view-transition');
const running = (page: Page) => page.evaluate(() => document.getAnimations().length);

test.describe('a tap while a screen changes', () => {
  test('counts on the new screen, and ends the movement', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await expect(card(page, 'Lemon cake')).toBeVisible();
    const movement = await hold(page);
    await card(page, 'Lemon cake').tap();
    await movement.begun(ofScreens);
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
    await movement.begun(ofScreens);
    await page.touchscreen.tap(...await middle(button(page, 'Back')));
    await expect(h1(page, 'Start')).toBeVisible();
  });
});

test.describe('going to a screen', () => {
  const direction = (page: Page) => page.evaluate(() => document.documentElement.dataset.direction);

  test('the browser’s forward moves forward, and finds the screen as she left it', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await card(page, 'Edit something').tap();
    await expect(h1(page, 'Edit')).toBeVisible();
    await expect.poll(async () => {
      await page.evaluate(() => window.scrollTo(0, 80));
      return page.evaluate(() => window.scrollY);
    }).toBe(80);
    await page.goBack();
    await expect(h1(page, 'Cards')).toBeVisible();
    expect(await direction(page)).toBe('back');
    await page.goForward();
    await expect(h1(page, 'Edit')).toBeVisible();
    expect(await direction(page)).toBe('forward');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(80);
    // Also after a reload in between.
    await page.reload();
    await page.goBack();
    await expect(h1(page, 'Cards')).toBeVisible();
    expect(await direction(page)).toBe('back');
  });

  test('takes 300 ms, and back 200 ms, all parts together', async ({ page }) => {
    await page.goto(`${PARTS}/cards`);
    await expect(card(page, 'Lemon cake')).toBeVisible();
    const longest = (all: Running[]) => Math.max(...all.map(({ duration, delay }) => duration + delay));
    let movement = await hold(page);
    await card(page, 'Lemon cake').tap();
    const there = await movement.begun(ofScreens);
    expect(longest(there)).toBe(300);
    expect(there.map(({ pseudo }) => pseudo)).toContain('::view-transition-group(bakes-picture)');
    await movement.go();
    await expect.poll(() => running(page)).toBe(0);
    movement = await hold(page);
    await button(page, 'Back').tap();
    expect(longest(await movement.begun(ofScreens))).toBe(200);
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
    const all = await movement.begun(ofScreens);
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
    const all = await movement.begun(ofScreens);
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
/** A finger on the content, as the page hears of it in both engines. Says for each step whether the page took it from the browser. */
const touch = (target: Locator, by: number[]) => target.evaluate((element, ways) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + Math.min(height / 2, 40)];
  const send = (type: string, dy: number) => {
    const finger = { identifier: 7, clientX: x, clientY: y + dy };
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
      touches: type === 'touchend' || type === 'touchcancel' ? [] : [finger], changedTouches: [finger],
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  };
  send('touchstart', 0);
  const taken = ways.map((dy) => send('touchmove', dy));
  Object.assign(window, { lift: (how = 'touchend') => send(how, ways.at(-1)!) });
  return taken;
}, by);
/** Says whether the page kept the end from the browser. */
const lift = (page: Page, how?: 'touchcancel') => page.evaluate((type) => (window as unknown as { lift(how?: string): boolean }).lift(type), how);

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
    const comes = (await movement.begun(({ target }) => target.includes('toast'))).filter(({ target }) => target.includes('toast'));
    expect(comes.filter(({ moves }) => moves).map(({ duration }) => duration)).toEqual([200]);
    expect(comes.filter(({ moves }) => !moves).map(({ duration }) => duration)).toEqual([100]);
    await movement.go();
    await expect.poll(() => running(page)).toBe(0);
    await button(page, 'Page undo').tap();
    await expect(message(page, 'Deleted')).toBeVisible();
    await expect.poll(() => running(page)).toBe(0);
    movement = await hold(page);
    await button(page, 'Undo').tap();
    const goes = (await movement.begun(({ target }) => target.includes('toast'))).filter(({ target }) => target.includes('toast'));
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
      const from = await middle(message(page, 'Deleted'));
      await finger(page, message(page, 'Deleted'), steps(way * 40, 0), { lift: false });
      const { x } = await box(toast(page, 'Deleted'));
      expect((x - before.x) * way).toBeGreaterThan(10);
      // From there on exactly as far as the finger.
      await page.mouse.move(from[0] + way * 90, from[1]);
      expect((await box(toast(page, 'Deleted'))).x - x).toBeCloseTo(way * 50, 0);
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
    expect((await movement.begun(({ moves }) => moves)).filter(({ target }) => target.includes('toast'))).toEqual([]);
    await movement.go();
  });

  test('with reduced motion it only fades', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const movement = await hold(page);
    await button(page, 'Page plain').tap();
    const all = (await movement.begun(({ target }) => target.includes('toast'))).filter(({ target }) => target.includes('toast'));
    expect(all.filter(({ moves, duration }) => moves && duration > 0)).toEqual([]);
    expect(all.map(({ duration }) => duration)).toContain(100);
    await movement.go();
  });
});

test.describe('controls', () => {
  const log = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);
  const control = (page: Page, name: string) => page.getByRole('switch', { name });
  const knob = (page: Page, name: string) => control(page, name).locator('span span');

  test.beforeEach(async ({ page }) => {
    await page.goto(`${PARTS}/controls`);
    await expect(control(page, 'On the menu')).toBeVisible();
  });

  test('the thumb of a switch slides for 200 ms', async ({ page }) => {
    const movement = await hold(page);
    await control(page, 'On the menu').tap();
    const slides = (await movement.begun(({ moves }) => moves)).filter(({ moves }) => moves);
    expect(slides.map(({ name, duration }) => [name, duration])).toEqual([['transform', 200]]);
    await expect(control(page, 'On the menu')).toBeChecked();
    // Again while it slides: that counts too.
    await control(page, 'On the menu').tap();
    await expect(control(page, 'On the menu')).not.toBeChecked();
    expect(await log(page)).toEqual(['true', 'false']);
    await movement.go();
  });

  test('a switch follows the finger, and the nearer side wins', async ({ page }) => {
    const it = control(page, 'On the menu');
    const rest = await box(knob(page, 'On the menu'));
    await finger(page, it, steps(16, 0), { lift: false });
    expect((await box(knob(page, 'On the menu'))).x - rest.x).toBeGreaterThan(12);
    await expect(it).not.toBeChecked();
    // Back again to less than half of the way: it stays as it was.
    await page.mouse.move((await middle(it))[0] + 5, (await middle(it))[1]);
    await page.mouse.up();
    await expect(it).not.toBeChecked();
    await expect.poll(async () => (await box(knob(page, 'On the menu'))).x).toBeCloseTo(rest.x, 0);
    await finger(page, it, steps(16, 0));
    await expect(it).toBeChecked();
    // On, and pulled further that way: it stays on.
    await finger(page, it, steps(30, 0));
    await expect(it).toBeChecked();
    await finger(page, it, steps(-30, 0));
    await expect(it).not.toBeChecked();
    expect(await log(page)).toEqual(['true', 'false']);
  });

  test('one that can’t be switched on goes back, and a locked one doesn’t move', async ({ page }) => {
    const rest = await box(knob(page, 'Refused'));
    await finger(page, control(page, 'Refused'), steps(20, 0));
    expect(await log(page)).toEqual(['refused']);
    await expect.poll(async () => (await box(knob(page, 'Refused'))).x).toBeCloseTo(rest.x, 0);
    const locked = await box(knob(page, 'Locked'));
    await finger(page, control(page, 'Locked'), steps(20, 0), { lift: false });
    expect((await box(knob(page, 'Locked'))).x).toBe(locked.x);
    await page.mouse.up();
    expect(await log(page)).toEqual(['refused']);
  });

  test('the white place slides to the type she chooses', async ({ page }) => {
    const movement = await hold(page);
    const chosen = () => page.getByRole('group', { name: 'Type' }).locator('[aria-hidden]');
    const place = (name: string) => box(button(page, name));
    expect((await box(chosen())).x).toBeCloseTo((await place('Cheesecake')).x, 0);
    await button(page, 'Dessert').tap();
    const slides = (await movement.begun(({ moves }) => moves)).filter(({ moves }) => moves);
    expect(slides.map(({ name, duration }) => [name, duration])).toEqual([['transform', 200]]);
    await movement.go();
    // To a pixel: the engines round the thirds differently.
    const off = async (side: 'x' | 'width') => Math.abs((await box(chosen()))[side] - (await place('Dessert'))[side]);
    await expect.poll(() => off('x')).toBeLessThan(1);
    expect(await off('width')).toBeLessThan(1);
  });

  test('every type fits its place at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.evaluate(() => document.fonts.ready);
    for (const name of ['Cheesecake', 'Cake', 'Dessert']) {
      await button(page, name).tap();
      const [inside, room] = await button(page, name).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return [range.getBoundingClientRect().width, element.getBoundingClientRect().width];
      });
      expect(inside, name).toBeLessThanOrEqual(room! - 4);
    }
  });

  test('a press changes the colour, and no word moves', async ({ page }) => {
    for (const [path, name] of [['/extras', 'Primary one'], ['/extras', 'Quiet one'], ['/cards', 'A card button']]) {
      await page.goto(`${PARTS}${path}`);
      const target = page.getByRole('button', { name: name! });
      await target.scrollIntoViewIfNeeded();
      const before = await box(target);
      await page.mouse.move(...await middle(target));
      await page.mouse.down();
      const look = () => target.evaluate((element) => {
        const { filter, backgroundColor, transform } = getComputedStyle(element);
        return { colour: `${filter} ${backgroundColor}`, transform };
      });
      const pressed = await look();
      expect(pressed.transform).toBe('none');
      expect(await box(target)).toEqual(before);
      await page.mouse.move(1, 1);
      await page.mouse.up();
      await expect.poll(async () => (await look()).colour).not.toBe(pressed.colour);
    }
  });

  test('with reduced motion nothing slides', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const rest = await box(knob(page, 'On the menu'));
    await control(page, 'On the menu').tap();
    expect((await box(knob(page, 'On the menu'))).x - rest.x).toBeGreaterThan(10);
  });
});

test('with reduced motion, “Loading…” still waits 400 ms', async ({ her: { page } }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/settings');
  await expect(h1(page, 'Settings')).toBeVisible();
  let answer = () => {};
  const asked = new Promise<void>((done) => { answer = done; });
  await page.route('**/rest/v1/cakes*', async (route) => { await asked; await route.continue().catch(() => {}); });
  const movement = await hold(page);
  await page.getByRole('link', { name: /Recently deleted/ }).tap();
  await expect.poll(async () => (await movement.held()).filter(({ delay }) => delay === 400)).toHaveLength(1);
  await expect(page.getByText('Loading…')).toBeHidden();
  await movement.go();
  await expect(page.getByText('Loading…')).toBeVisible();
  answer();
});

test('an amount follows her typing at once, and moves after a tap', async ({ page }) => {
  await page.goto(`${PARTS}/controls`);
  const field = page.getByLabel('Charge', { exact: true });
  await field.tap();
  // Every text it shows from now on.
  const shown = await page.evaluateHandle(() => {
    const seen: string[] = [];
    const look = () => {
      const text = document.querySelector<HTMLElement>('[data-text]')!.dataset.text!;
      if (seen.at(-1) !== text) seen.push(text);
      requestAnimationFrame(look);
    };
    look();
    return seen;
  });
  const texts = async () => (await shown.jsonValue()).map((text) => text.replace('\u00a0', ' '));
  await page.keyboard.type('72', { delay: 60 });
  await expect.poll(async () => (await texts()).at(-1)).toBe('32,00 €');
  expect(await texts()).toEqual(['10,00 €', '-33,00 €', '32,00 €']);
  // Though the field still has the focus.
  await button(page, 'Charge 80').tap();
  await expect.poll(async () => (await texts()).at(-1)).toBe('40,00 €');
  expect((await texts()).length).toBeGreaterThan(4);
});

test('a finger has 48 px to meet, and 8 px between two buttons', async ({ page }) => {
  await page.goto(`${PARTS}/cards`);
  await expect(card(page, 'Lemon cake')).toBeVisible();
  /** How far from its middle a button is still the one that is met: left, right, up, down. */
  const reach = (target: Locator) => target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    return ([[-1, 0], [1, 0], [0, -1], [0, 1]] as const).map(([dx, dy]) => {
      let far = 0;
      while (far < 200 && element.contains(document.elementFromPoint(x + dx * (far + 0.5), y + dy * (far + 0.5)))) far += 0.5;
      return far;
    });
  });
  const size = async (target: Locator) => {
    const [left, right, up, down] = await reach(target);
    return [left! + right!, up! + down!] as const;
  };
  for (const target of [button(page, 'Settings'), button(page, 'All'), button(page, 'Round ones')]) {
    const [width, height] = await size(target);
    expect(width, `${await target.textContent()} wide`).toBeGreaterThanOrEqual(47);
    expect(height, `${await target.textContent()} high`).toBeGreaterThanOrEqual(47);
  }
  // It looks as before.
  expect((await box(button(page, 'Settings'))).height).toBe(44);
  await page.goto(`${PARTS}/main`);
  await expect.poll(async () => {
    await page.evaluate(() => window.scrollTo(0, 600));
    return page.locator('[data-bar][data-collapsed]').count();
  }).toBe(1);
  const [add, settings] = [button(page, 'Add item'), button(page, 'Settings')];
  const free = await page.evaluate(([from, to, y]) => {
    let count = 0;
    for (let x = from!; x < to!; x += 0.5) if (!document.elementFromPoint(x, y!)?.closest('button')) count += 0.5;
    return count;
  }, [(await middle(add))[0], (await middle(settings))[0], (await middle(settings))[1]]);
  expect(free).toBeGreaterThanOrEqual(8);
});

test('a long press on a card selects nothing and opens no preview', async ({ page }) => {
  await page.goto(`${PARTS}/cards`);
  for (const target of [card(page, 'Lemon cake'), button(page, 'Settings'), page.getByRole('navigation').getByRole('link').first()]) {
    expect(await target.evaluate((element) => getComputedStyle(element).getPropertyValue('user-select')
      || getComputedStyle(element).getPropertyValue('-webkit-user-select'))).toBe('none');
  }
  // Android's menu. What isn't a link keeps its own.
  const stopped = (target: Locator) => target.evaluate((element) => {
    const event = new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: 'touch' });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(await stopped(card(page, 'Lemon cake'))).toBe(true);
  expect(await stopped(h1(page, 'Cards'))).toBe(false);
  // Only Safari on a phone has this one, so here it is read from the style sheet.
  const rules = await page.evaluate(() => [...document.querySelectorAll('style')].map(({ textContent }) => textContent).join(''));
  expect(rules).toMatch(/button, a\[href\], summary\) \{[^}]*-webkit-touch-callout: none/);
});

test.describe('lists', () => {
  const rows = (page: Page) => page.getByRole('main').getByRole('listitem');
  const open = (page: Page, name: string) => rows(page).filter({ hasText: name }).getByRole('button');
  /** It is used in a cake, so Fofa asks. Before the last tap, `ready`. */
  const remove = async (page: Page, name: string, ready = async () => {}) => {
    await open(page, name).tap();
    await arrived(page);
    await page.getByRole('dialog').getByRole('button', { name: /^Delete/ }).tap();
    const asks = page.getByRole('dialog', { name: /^Delete/ });
    await expect(asks).toBeVisible();
    await arrived(page);
    await ready();
    await asks.getByRole('button', { name: 'Delete', exact: true }).tap();
  };
  /** The rows that travel, and those that fade. */
  const ofRows = (all: Running[]) => ({
    travel: all.filter(({ moves, name }) => moves && name === 'row'),
    fade: all.filter(({ moves, name }) => !moves && name === 'row'),
  });

  test('a deleted ingredient fades, the others close up, and Undo opens the place again', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/pantry');
    await expect(open(page, 'Flour')).toBeVisible();
    const count = await rows(page).count();
    const next = rows(page).nth(3);
    const [name, place] = [await next.textContent(), await box(next)];
    const flour = await box(rows(page).nth(2));
    await expect(rows(page).nth(2)).toContainText('Flour');
    await remove(page, 'Flour');
    await expect(rows(page)).toHaveCount(count - 1);
    await arrived(page);
    await expect(rows(page).nth(2)).toHaveText(name!);
    expect((await box(rows(page).nth(2))).y).toBeCloseTo(flour.y, 0);

    let movement = await hold(page);
    await button(page, 'Undo').tap();
    let { travel, fade } = ofRows(await movement.begun(({ name: called }) => called === 'row'));
    expect(new Set(travel.map(({ duration }) => duration))).toEqual(new Set([200]));
    expect(new Set([...travel, ...fade].map(({ delay }) => delay))).toEqual(new Set([0]));
    expect(fade.map(({ duration }) => duration)).toEqual([100]);
    // They begin where they were.
    expect((await box(rows(page).nth(3))).y).toBeCloseTo(flour.y, 0);
    await movement.go();
    await expect.poll(async () => (await box(rows(page).nth(3))).y).toBeCloseTo(place.y, 0);

    // And away again. In the middle of it, one that has gone can't be pressed or heard.
    await remove(page, 'Flour', async () => { movement = await hold(page); });
    ({ travel, fade } = ofRows(await movement.begun(({ name: called }) => called === 'row')));
    expect(travel.length).toBeGreaterThan(2);
    expect(fade.map(({ duration }) => duration)).toEqual([100]);
    // The two panels still cover the list: it begins once they are nearly gone.
    expect(new Set([...travel, ...fade].map(({ delay }) => delay))).toEqual(new Set([100]));
    await expect(rows(page)).toHaveCount(count - 1);
    await movement.go();
    await expect(page.locator('main li')).toHaveCount(count - 1);
    // Nothing is left on the rows that stay.
    await expect.poll(() => page.evaluate(() => document.querySelector('main')!.getAnimations({ subtree: true }).length)).toBe(0);
  });

  test('searching, filters and another device move nothing', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/pantry');
    await expect(open(page, 'Flour')).toBeVisible();
    const movement = await hold(page);
    const find = page.getByRole('searchbox');
    if (await find.count() > 0) {
      await find.fill('flour');
      await expect(rows(page)).toHaveCount(1);
      await find.fill('');
    }
    const count = await rows(page).count();
    const { error } = await client.from('ingredients').update({ deleted_at: new Date().toISOString() }).ilike('name', 'Flour%');
    if (error) throw error;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await expect(rows(page)).toHaveCount(count - 1);
    expect(ofRows(await movement.held())).toEqual({ travel: [], fade: [] });
    await movement.go();
  });

  test('a row of the recipe goes, and what is below follows', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/');
    await card(page, 'Basque cheesecake').tap();
    await page.getByRole('link', { name: 'Edit recipe' }).tap();
    const line = page.locator('[data-row]');
    await expect(line.first()).toBeVisible();
    await arrived(page);
    const count = await line.count();
    await line.first().getByRole('button').first().tap();
    const movement = await hold(page);
    const search = page.getByRole('combobox').or(page.getByRole('searchbox')).first();
    const before = await box(search);
    await page.getByRole('button', { name: /^Remove/ }).tap();
    await movement.begun(({ name }) => name === 'row');
    expect((await box(search)).y).toBeCloseTo(before.y, 0);
    await expect(line).toHaveCount(count - 1);
    await movement.go();
    await expect.poll(async () => before.y - (await box(search)).y).toBeGreaterThan(60);
  });
});

test.describe('panels', () => {
  const dialog = (page: Page) => page.getByRole('dialog');
  const panel = (page: Page) => dialog(page).locator('[data-panel]');
  const shade = (page: Page) => page.locator('dialog [data-part=shade]');
  /** What is left of a closed panel, on its way out. */
  const picture = (page: Page, part: 'panel' | 'shade' = 'panel') => page.locator(`[popover][data-leaving] [data-part=${part}]`);
  const isPanel = ({ target }: Running) => /panel|shade/.test(target);
  const depth = (page: Page) => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0);
  const opacity = (target: Locator) => target.evaluate((element) => Number(getComputedStyle(element).opacity));

  const open = async (page: Page, path = '/parts', name = 'Open sheet') => {
    await page.goto(`${PARTS}${path}`);
    await button(page, name).tap();
    await expect(dialog(page)).toBeVisible();
    await arrived(page);
  };

  test('one rises in 400 ms with its shade, and can be closed meanwhile', async ({ page }) => {
    await page.goto(`${PARTS}/parts`);
    await expect(button(page, 'Open sheet')).toBeVisible();
    const movement = await hold(page);
    await button(page, 'Open sheet').tap();
    const rises = (await movement.begun(isPanel)).filter(isPanel);
    expect(rises.map(({ target, duration, moves }) => [target.includes('panel') ? 'panel' : 'shade', duration, moves]).sort())
      .toEqual([['panel', 400, true], ['shade', 400, false]]);
    // It begins below the screen.
    expect((await box(panel(page))).y).toBeCloseTo(page.viewportSize()!.height, 0);
    await movement.go();
    await arrived(page);
    const place = await box(panel(page));
    expect(place.y + place.height).toBeCloseTo(page.viewportSize()!.height, 0);
  });

  for (const [how, close] of [
    ['its button', (page: Page) => button(page, 'Close').tap()],
    ['a tap outside', (page: Page) => page.touchscreen.tap(200, 40)],
    ['Escape', (page: Page) => page.keyboard.press('Escape')],
    ['the phone’s back', (page: Page) => page.goBack()],
  ] as const) {
    test(`closed by ${how}, it is gone at once, and only its picture goes down in 200 ms`, async ({ page }) => {
      await open(page);
      const place = await box(panel(page));
      const movement = await hold(page);
      await close(page);
      const goes = (await movement.begun(isPanel)).filter(isPanel);
      expect(goes.map(({ target, duration, moves }) => [target.includes('panel') ? 'panel' : 'shade', duration, moves]).sort())
        .toEqual([['panel', 200, true], ['shade', 200, false]]);
      // Everything is as if there were no picture: the panel, its step, the focus.
      await expect(page.locator('dialog')).toHaveCount(0);
      await expect.poll(() => depth(page)).toBe(0);
      await expect(button(page, 'Open sheet')).toBeFocused();
      await expect(button(page, 'Close')).toHaveCount(0);
      expect(await page.locator('[popover][data-leaving]').evaluate((element) => [(element as HTMLElement).inert, element.getAttribute('aria-hidden')])).toEqual([true, 'true']);
      // It begins in the panel's place.
      const at = await box(picture(page));
      expect([at.x, at.y, at.width, at.height].map(Math.round)).toEqual([place.x, place.y, place.width, place.height].map(Math.round));
      await movement.go();
      await expect(page.locator('[data-leaving] [data-part]')).toHaveCount(0);
    });
  }

  test('her next tap counts while the picture is still going', async ({ page }) => {
    await open(page);
    const movement = await hold(page);
    await page.touchscreen.tap(200, 40);
    await movement.begun(isPanel);
    // Not where she has just tapped: that would be a double tap.
    await button(page, 'Back').tap();
    await expect(h1(page, 'Start')).toBeVisible();
    await movement.go();
  });

  test('from one panel to the next the shade stays, and the first leaves under no second one', async ({ page }) => {
    await open(page);
    const movement = await hold(page);
    await button(page, 'Next sheet').tap();
    const all = (await movement.begun(isPanel)).filter(isPanel);
    expect(all.map(({ target, duration }) => [target.includes('panel') ? 'panel' : 'shade', duration]).sort()).toEqual([['panel', 200], ['panel', 400]]);
    await expect(shade(page)).toHaveCount(1);
    expect(await opacity(shade(page))).toBe(1);
    await expect(picture(page, 'shade')).toHaveCount(0);
    await movement.go();
    await expect(page.getByLabel('Note')).toBeFocused();
  });

  test('closed while the screen changes, it goes down over the new one', async ({ page }) => {
    await open(page);
    const movement = await hold(page);
    await button(page, 'Close and leave').tap();
    const all = await movement.begun(ofScreens);
    const ofPicture = all.filter(({ pseudo }) => /-(old|new)\(leaving-/.test(pseudo));
    expect(ofPicture.map(({ pseudo, name, duration }) => [pseudo, name, duration]).sort()).toEqual([
      ['::view-transition-old(leaving-panel)', 'go-down', 300], ['::view-transition-old(leaving-shade)', 'fade-out', 300],
    ]);
    await expect(h1(page, 'Done')).toBeVisible();
    await expect(page.locator('[popover]')).toHaveCount(0);
    await movement.go();
  });

  test('the shade follows the finger, and past a quarter the panel goes on from there', async ({ page }) => {
    await open(page);
    const place = await box(panel(page));
    const grip = dialog(page).locator('[data-handle]');
    await finger(page, grip, steps(0, place.height * 0.2), { lift: false, pause: 40 });
    expect((await box(panel(page))).y - place.y).toBeCloseTo(place.height * 0.2, 0);
    expect(await opacity(shade(page))).toBeCloseTo(0.8, 1);
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(dialog(page)).toBeVisible();
    await expect.poll(async () => (await box(panel(page))).y).toBeCloseTo(place.y, 0);
    await expect.poll(() => opacity(shade(page))).toBe(1);

    await finger(page, grip, steps(0, place.height * 0.3), { lift: false, pause: 40 });
    await page.waitForTimeout(150);
    const movement = await hold(page);
    await page.mouse.up();
    await movement.begun(isPanel);
    await expect(page.locator('dialog')).toHaveCount(0);
    expect((await box(picture(page))).y - place.y).toBeCloseTo(place.height * 0.3, 0);
    expect(await opacity(picture(page, 'shade'))).toBeCloseTo(0.7, 1);
    await movement.go();
  });

  test('she can take hold of it while it rises', async ({ page }) => {
    await page.goto(`${PARTS}/parts`);
    const movement = await hold(page);
    await button(page, 'Open sheet').tap();
    await movement.begun(isPanel);
    await page.evaluate(() => {
      for (const animation of (window as unknown as { state: { held: Set<Animation> } }).state.held) animation.currentTime = 120;
    });
    const half = await box(panel(page));
    await finger(page, dialog(page).locator('[data-handle]'), steps(0, 30), { lift: false, pause: 40 });
    expect((await box(panel(page))).y - half.y).toBeCloseTo(30, 0);
    await page.waitForTimeout(150);
    await page.mouse.up();
    await movement.go();
  });

  test('its content pulls it down only from the top, and never from a field', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await open(page, '/long', 'Add item');
    const place = await box(panel(page));
    const moved = async () => (await box(panel(page))).y - place.y;
    const body = dialog(page).locator('[data-body]');
    const button_ = dialog(page).getByRole('button', { name: 'Long message' });
    // From the top: the page takes every step from the browser, so that nothing scrolls.
    expect(await touch(button_, [3, 20, 50])).toEqual([true, true, true]);
    expect(await moved()).toBeCloseTo(30, 0);
    await page.waitForTimeout(150);
    await lift(page);
    await expect.poll(moved).toBeCloseTo(0, 0);
    // Upwards, and from a field, the browser goes on as always.
    expect(await touch(button_, [-10, -40])).toEqual([false, false]);
    await lift(page);
    expect(await touch(dialog(page).getByLabel('Field 1'), [10, 60])).toEqual([false, false]);
    await lift(page);
    // Scrolled: it is the content that moves.
    await body.evaluate((element) => element.scrollTo(0, 100));
    expect(await touch(button_, [10, 60])).toEqual([false, false]);
    await lift(page);
    expect(await moved()).toBeCloseTo(0, 0);
    await body.evaluate((element) => element.scrollTo(0, 0));
    await touch(button_, [10, place.height * 0.4]);
    await page.waitForTimeout(150);
    await lift(page);
    await expect(page.locator('dialog')).toHaveCount(0);
  });

  test('a tap brings no ring around Close, a key does', async ({ page }) => {
    await open(page);
    const ring = (target: Locator) => target.evaluate((element) => element === document.activeElement && getComputedStyle(element).outlineStyle !== 'none');
    await expect(dialog(page).locator(':focus')).toHaveCount(1);
    expect(await ring(button(page, 'Close'))).toBe(false);
    await button(page, 'Close').tap();
    await expect(button(page, 'Open sheet')).toBeFocused();
    expect(await ring(button(page, 'Open sheet'))).toBe(false);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await button(page, 'Open sheet').focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    expect(await dialog(page).locator(':focus').evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe('none');
  });

  test('with reduced motion it only fades, there and back', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${PARTS}/parts`);
    let movement = await hold(page);
    await button(page, 'Open sheet').tap();
    const comes = (await movement.begun(isPanel)).filter(isPanel);
    expect(comes.map(({ duration, moves }) => [duration, moves])).toEqual([[100, false], [100, false]]);
    await movement.go();
    movement = await hold(page);
    await button(page, 'Close').tap();
    const goes = (await movement.begun(isPanel)).filter(isPanel);
    expect(goes.map(({ duration, moves }) => [duration, moves])).toEqual([[100, false], [100, false]]);
    await movement.go();
  });
});

test.describe('the picture of a closed panel looks exactly like the panel', () => {
  const dialog = (page: Page) => page.getByRole('dialog').last();
  const inDialog = (page: Page, name: string | RegExp) => dialog(page).getByRole('button', { name });
  const cake = async (page: Page) => {
    await page.goto('/');
    await card(page, 'Basque cheesecake').tap();
    await expect(h1(page, 'Basque cheesecake')).toBeVisible();
  };
  const ingredient = async (page: Page) => {
    await page.goto('/pantry');
    await page.getByRole('main').getByRole('listitem').filter({ hasText: 'Flour' }).getByRole('button').tap();
    await expect(dialog(page)).toBeVisible();
    await arrived(page);
  };
  const drawn = (page: Page) => expect.poll(() => dialog(page).getByRole('img').first().evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const PANELS: [name: string, open: (page: Page) => Promise<void>][] = [
    ['more actions', async (page) => { await cake(page); await button(page, 'More actions').tap(); }],
    ['scale', async (page) => { await cake(page); await button(page, 'More actions').tap(); await arrived(page); await inDialog(page, /^Scale/).tap(); await expect(dialog(page).getByRole('heading', { name: /Scale/ })).toBeVisible(); }],
    ['the ticket', async (page) => { await cake(page); await button(page, 'Ticket').tap(); await drawn(page); }],
    ['the ticket, large', async (page) => {
      await cake(page);
      await button(page, 'Ticket').tap();
      await drawn(page);
      await arrived(page);
      await dialog(page).getByRole('button', { name: 'Look closer' }).first().tap();
      await expect(page.locator('[data-scroll]')).toBeVisible();
    }],
    ['a new ingredient, half typed', async (page) => {
      await page.goto('/pantry');
      await button(page, 'Add ingredient').tap();
      await dialog(page).getByLabel('Ingredient', { exact: true }).fill('Vanilla 50 g');
    }],
    ['an ingredient, scrolled', async (page) => { await ingredient(page); await dialog(page).locator('[data-body]').evaluate((body) => body.scrollTo(0, 60)); }],
    ['the question before deleting, over the form', async (page) => { await ingredient(page); await inDialog(page, /^Delete/).tap(); await expect(page.getByRole('dialog', { name: /^Delete/ })).toBeVisible(); }],
    ['weight and description', async (page) => { await page.goto('/menu'); await page.getByRole('main').getByRole('button').filter({ hasText: 'Basque cheesecake' }).tap(); }],
    ['posters', async (page) => { await page.goto('/menu'); await page.getByRole('button', { name: /^Make 1 poster/ }).tap(); await drawn(page); }],
    ['usual costs', async (page) => { await page.goto('/settings'); await page.getByRole('main').getByRole('button', { name: /usual costs/i }).tap(); }],
  ];

  for (const [name, open] of PANELS) {
    test(name, async ({ her: { page, client } }) => {
      await seed(client, 'sample');
      // So that nothing blinks in the pictures.
      await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
        document.head.append(Object.assign(document.createElement('style'), { textContent: '* { caret-color: transparent !important }' }));
      }));
      await open(page);
      await expect(dialog(page)).toBeVisible();
      await arrived(page);
      const count = await page.locator('dialog[open]').count();
      // Without the ring of the field in use, which goes with the focus.
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await page.waitForTimeout(200);
      const before = await page.screenshot();
      const movement = await hold(page);
      await page.goBack();
      await expect(page.locator('dialog[open]')).toHaveCount(count - 1);
      await movement.begun(({ target }) => /panel|scroll/.test(target));
      const picture = await page.screenshot();
      const different = await page.evaluate(async (files) => {
        const [one, two] = await Promise.all(files.map(async (file) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${file}`)).blob());
          const canvas = new OffscreenCanvas(image.width, image.height);
          const pen = canvas.getContext('2d')!;
          pen.drawImage(image, 0, 0);
          return pen.getImageData(0, 0, image.width, image.height).data;
        }));
        let count = 0;
        for (let at = 0; at < one!.length; at += 4) if (Math.abs(one![at]! - two![at]!) > 24) count += 1;
        return count / (one!.length / 4);
      }, [before.toString('base64'), picture.toString('base64')]);
      expect(different, 'part of the pixels').toBeLessThan(0.002);
      await movement.go();
      await expect(page.locator('[popover][data-leaving]')).toHaveCount(0);
    });
  }
});

test('while her cakes are on their way, the page’s head is there, and grey cards after 400 ms', async ({ page }) => {
  // The styles come first, so that the first frame can be looked at.
  await page.goto(`${PARTS}/controls`);
  const grey = page.locator('[data-grey]');
  const visit = async (path: string) => {
    const movement = await hold(page);
    await page.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, path);
    await expect(page.locator('[data-placeholder]')).toBeVisible();
    return movement;
  };
  let movement = await visit('/waiting');
  await expect(h1(page, 'Cakes')).toBeVisible();
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(grey).toBeHidden();
  await expect.poll(async () => (await movement.held()).filter(({ delay }) => delay === 400)).toHaveLength(1);
  await movement.go();
  await expect(grey).toBeVisible();
  await expect(page.getByRole('status').getByText('Loading…')).toHaveCount(1);
  // Nothing that looks like a page before it is known who she is.
  movement = await visit('/waiting/unknown');
  await expect(page.getByRole('heading')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await movement.go();
});

test.describe('a panel over another', () => {
  const panels = (page: Page) => page.locator('dialog[open] > [data-panel]');
  const top = async (page: Page, at: number) => (await box(panels(page).nth(at))).y;

  test('pulling the upper one leaves the lower one alone', async ({ page }) => {
    await page.goto(`${PARTS}/parts`);
    await button(page, 'Open sheet').tap();
    await button(page, 'Child sheet').tap();
    await expect(panels(page)).toHaveCount(2);
    await arrived(page);
    const [lower, upper] = [await top(page, 0), await top(page, 1)];
    await touch(button(page, 'Close both'), [20, 40]);
    expect(await top(page, 1) - upper).toBeGreaterThan(15);
    expect(await top(page, 0)).toBeCloseTo(lower, 0);
    await page.waitForTimeout(150);
    await lift(page);
    // Far enough to close: only the upper one does.
    await expect.poll(() => top(page, 1)).toBeCloseTo(upper, 0);
    await touch(button(page, 'Close both'), [20, 150]);
    await page.waitForTimeout(150);
    await lift(page);
    await expect(page.locator('dialog[open]')).toHaveCount(1);
    expect(await top(page, 0)).toBeCloseTo(lower, 0);
  });

  test('a large poster can be scrolled up and down, and its panel stays', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto('/menu');
    await page.getByRole('button', { name: /^Make 1 poster/ }).tap();
    await button(page, 'Look closer').first().tap();
    const picture = page.locator('[data-scroll]');
    await expect(picture).toBeVisible();
    await arrived(page);
    await picture.evaluate((element) => element.scrollTo(0, 400));
    // Playwright may have moved the panel's content to tap the poster.
    await page.locator('dialog [data-body]').evaluate((element) => element.scrollTo(0, 0));
    const lower = await top(page, 0);
    // The browser gets the whole pull, so it scrolls.
    expect(await touch(picture, [10, 60, 300])).toEqual([false, false, false]);
    await page.waitForTimeout(150);
    await lift(page);
    expect(await top(page, 0)).toBeCloseTo(lower, 0);
    await expect(page.locator('dialog[open]')).toHaveCount(2);
    if (page.context().browser()!.browserType().name() !== 'chromium') return;
    // And with a real finger.
    const [x, y] = await middle(picture);
    await slide(page, x, y - 100, 0, 200);
    await expect.poll(() => picture.evaluate((element) => element.scrollTop)).toBeLessThan(300);
    await expect(page.locator('dialog[open]')).toHaveCount(2);
    expect(await top(page, 0)).toBeCloseTo(lower, 0);
  });

  test('the question over the ingredient form closes alone, and her price stays', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    await page.goto(`http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 10}/?ingredient`);
    await expect(page.getByText('Can save')).toBeVisible({ timeout: 15_000 });
    await button(page, 'Change flour').tap();
    await arrived(page);
    await page.getByLabel('What did you pay?').fill('7,77');
    await page.getByLabel('Unit').selectOption('piece');
    await button(page, 'Save').tap();
    const question = page.getByRole('dialog', { name: 'Change the unit?' });
    await expect(question).toBeVisible();
    await arrived(page);
    await touch(question.getByText(/uses this in/), [20, 250]);
    await page.waitForTimeout(150);
    await lift(page);
    await expect(question).toHaveCount(0);
    await expect(page.getByLabel('What did you pay?')).toHaveValue('7,77');
  });
});

/** A real finger, by Chromium's own protocol: down, `dx` and `dy` further in steps of 2 px, and up. */
async function slide(page: Page, x: number, y: number, dx: number, dy: number) {
  const touches = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: [number, number]) => touches.send('Input.dispatchTouchEvent', {
    type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
  });
  await send('touchStart', [x, y]);
  const count = Math.ceil(Math.hypot(dx, dy) / 2);
  for (let step = 1; step <= count; step += 1) await send('touchMove', [x + (dx * step) / count, y + (dy * step) / count]);
  await send('touchEnd');
  await touches.detach();
}

test.describe('a tap counts, also when the finger slides a little', () => {
  const log = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);
  const WAYS = [0, 2, 4, 6, 8, 9, 10, 12, 14];

  test('on a switch and on Undo', async ({ page }) => {
    const chromium = page.context().browser()!.browserType().name() === 'chromium';
    // WebKit has no real finger for tests: its mouse goes the same way.
    const press = async (target: Locator, dx: number, dy: number) => (chromium
      ? slide(page, ...await middle(target), dx, dy) : finger(page, target, dx || dy ? steps(dx, dy, 4) : [], { pause: 4 }));
    await page.goto(`${PARTS}/controls`);
    const control = page.getByRole('switch', { name: 'On the menu' });
    await expect(control).toBeVisible();
    let on = false;
    const missed: string[] = [];
    for (const far of WAYS) {
      for (const dx of [far, -far]) {
        await press(control, dx, 0);
        await page.waitForTimeout(60);
        const now = await control.getAttribute('aria-checked') === 'true';
        // From 10 px on it can be a pull to the side where it is already.
        if (now === on) missed.push(`switch, ${on ? 'on' : 'off'}, ${dx} px`);
        on = now;
      }
    }
    await page.goto(`${PARTS}/parts`);
    for (const far of WAYS) {
      for (const dx of [far, -far]) {
        const before = (await log(page)).length;
        await button(page, 'Page undo').tap();
        await arrived(page);
        await press(button(page, 'Undo'), dx, 0);
        await page.waitForTimeout(60);
        if ((await log(page)).length === before) missed.push(`Undo, ${dx} px`);
      }
    }
    expect(missed).toEqual([]);
  });

  test('on everything else she presses, sideways and down', async ({ page }) => {
    test.skip(page.context().browser()!.browserType().name() !== 'chromium', 'needs a real finger');
    test.setTimeout(90_000);
    const PLACES: [path: string, open: string | null, target: (page: Page) => Locator][] = [
      ['/cards', null, (on) => card(on, 'Lemon cake')],
      ['/cards', null, (on) => on.getByRole('button', { name: 'A panel' })],
      ['/cards', null, (on) => button(on, 'Round ones')],
      ['/cards', null, (on) => button(on, 'Settings')],
      ['/controls', null, (on) => button(on, 'Dessert')],
      ['/parts', 'Open sheet', (on) => button(on, 'Next sheet')],
      ['/parts', 'Open sheet', (on) => button(on, 'Close')],
      ['/titled/Footer', '', (on) => button(on, 'Save')],
    ];
    const missed: string[] = [];
    for (const [path, open, target] of PLACES) {
      for (const [dx, dy] of [[6, 0], [14, 0], [-14, 0], [0, 6], [0, 10], [0, 14], [0, -14]] as const) {
        await page.goto(`${PARTS}${path}`);
        if (open) await button(page, open).tap();
        await expect(target(page)).toBeVisible();
        await target(page).scrollIntoViewIfNeeded();
        await arrived(page);
        const clicks = await page.evaluateHandle(() => {
          const seen: string[] = [];
          window.addEventListener('click', (event) => seen.push((event.target as Element).closest('a, button')?.textContent ?? ''), true);
          return seen;
        });
        const name = await target(page).textContent();
        await page.waitForTimeout(400);
        await slide(page, ...await middle(target(page)), dx, dy);
        await page.waitForTimeout(60);
        if (!(await clicks.jsonValue()).includes(name!)) missed.push(`${name} ${dx}, ${dy}`);
      }
    }
    expect(missed).toEqual([]);
  });

  test('the content of a panel is held from the first pixel down, and the tap still counts, once', async ({ page }) => {
    await page.goto(`${PARTS}/parts`);
    const next = button(page, 'Next sheet');
    const clicks = () => page.evaluate(() => (window as unknown as { clicks: string[] }).clicks);
    // As far as a finger slides in a tap. Safari holds back its scrolling only if the first movement is
    // taken from it, and may then send no click of its own.
    for (const [ways, taken, count] of [[[1, 3, 6], true, 1], [[2, 9, 14], true, 1], [[1, 9, 24], true, 0], [[-2, -6], false, 0]] as const) {
      await button(page, 'Open sheet').tap();
      await arrived(page);
      await page.waitForTimeout(400);
      await page.evaluate(() => {
        const seen: string[] = [];
        Object.assign(window, { clicks: seen });
        window.addEventListener('click', (event) => { seen.push((event.target as Element).textContent ?? ''); event.stopImmediatePropagation(); }, { capture: true });
      });
      expect(await touch(next, [...ways]), ways.join()).toEqual(ways.map(() => taken));
      await page.waitForTimeout(150);
      // Then the browser sends no second click.
      expect(await lift(page), ways.join()).toBe(count === 1);
      await arrived(page);
      expect(await clicks(), ways.join()).toEqual(Array(count).fill('Next sheet'));
      await page.reload();
    }
    // And it does what it says.
    await button(page, 'Open sheet').tap();
    await arrived(page);
    await page.waitForTimeout(400);
    await touch(next, [2, 5]);
    await lift(page);
    await expect(page.getByRole('dialog', { name: 'Second' })).toBeVisible();
  });
});

test.describe('the first moment of a new screen', () => {
  /** Presses this as soon as the cake's page is drawn, or `after` some ms. */
  const pressEarly = (page: Page, name: string, after = 0) => page.evaluate(({ name, after }) => {
    const press = () => {
      const target = [...document.querySelectorAll<HTMLElement>('button, a, input')]
        .find((element) => (element.getAttribute('aria-label') ?? element.textContent) === name || element.matches(`input[id]:not([type=checkbox])`) && name === 'field')!;
      const { left, top, width, height } = target.getBoundingClientRect();
      const how = { bubbles: true, cancelable: true, detail: 1, clientX: left + width / 2, clientY: top + height / 2, isPrimary: true };
      for (const [Type, type] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown'], [MouseEvent, 'click']] as const) {
        const event = new Type(type, how);
        // Safari's "mousedown" is stopped for the focus (pressing.ts).
        if (!target.dispatchEvent(event) && type === 'click') Object.assign(window, { stopped: true });
      }
      Object.assign(window, { pressed: true });
    };
    new MutationObserver((_, observer) => {
      if (document.querySelector('h1')?.textContent !== 'Lemon cake') return;
      observer.disconnect();
      if (after) setTimeout(press, after);
      else press();
    }).observe(document.body, { subtree: true, childList: true });
  }, { name, after });
  const state = (page: Page) => page.evaluate(() => {
    const { pressed, stopped, log } = window as unknown as { pressed?: true; stopped?: true; log: string[] };
    return { pressed: pressed ?? false, stopped: stopped ?? false, log };
  });
  const open = async (page: Page, name: string, after?: number) => {
    await page.goto(`${PARTS}/cards`);
    await expect(card(page, 'Lemon cake')).toBeVisible();
    await pressEarly(page, name, after);
    await card(page, 'Lemon cake').tap();
    await expect.poll(async () => (await state(page)).pressed).toBe(true);
  };

  test('a tap she can’t have meant does nothing', async ({ page }) => {
    await open(page, 'Share');
    expect(await state(page)).toMatchObject({ stopped: true, log: [] });
  });

  test('after 100 ms every tap counts', async ({ page }) => {
    await open(page, 'Share', 130);
    expect(await state(page)).toMatchObject({ stopped: false, log: ['share'] });
  });

  test('Back and a field count from the first moment', async ({ page }) => {
    await open(page, 'field');
    expect((await state(page)).stopped).toBe(false);
    await open(page, 'Back');
    await expect(h1(page, 'Cards')).toBeVisible();
  });

  test('so does a tab', async ({ page }) => {
    await page.goto(`${PARTS}/main`);
    await expect(h1(page, 'Main list')).toBeVisible();
    await page.evaluate(() => {
      new MutationObserver((_, observer) => {
        if (document.querySelector('h1')?.textContent !== 'Pantry list') return;
        observer.disconnect();
        setTimeout(() => {
          const tab = [...document.querySelectorAll('nav a')].find(({ textContent }) => textContent === 'Menu')!;
          for (const type of ['pointerdown', 'mousedown', 'click']) {
            tab.dispatchEvent(new (type === 'pointerdown' ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, detail: 1, isPrimary: true } as PointerEventInit));
          }
        });
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await page.getByRole('navigation').getByRole('link', { name: 'Pantry' }).tap();
    await expect(h1(page, 'Menu list')).toBeVisible();
  });
});

test.describe('what only she has done moves a list', () => {
  const moved = async (page: Page, first: string | null, wait: number, then: string) => {
    await page.goto(`${PARTS}/rows`);
    await expect(button(page, 'She changes Bread')).toBeVisible();
    if (first) await button(page, first).tap();
    await page.waitForTimeout(wait);
    const movement = await hold(page);
    await button(page, then).tap();
    await expect(page.locator('main li:not([data-leaving])')).toHaveCount(4);
    // Two frames, in which it would have begun.
    await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
    const rows = (await movement.held()).filter(({ name }) => name === 'row').length;
    await movement.go();
    return rows > 0;
  };

  test('a deletion elsewhere doesn’t, right after a change of hers to another row, or long after one to the same', async ({ page }) => {
    expect(await moved(page, null, 0, 'She deletes Bread')).toBe(true);
    expect(await moved(page, 'She changes Bread', 0, 'Cream goes elsewhere')).toBe(false);
    // What she did is over after a second.
    expect(await moved(page, 'She changes Bread', 1100, 'Bread goes elsewhere')).toBe(false);
  });
});

test.describe('nothing is done that she didn’t mean', () => {
  const log = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);

  test('a message pulled by its Undo: the click some browsers still send presses nothing, a key does', async ({ page }) => {
    await page.goto(`${PARTS}/parts`);
    await button(page, 'Page undo').tap();
    await arrived(page);
    await finger(page, button(page, 'Undo'), steps(-60, 0), { pause: 30 });
    await page.waitForTimeout(150);
    const click = (detail: number) => button(page, 'Undo').evaluate((element, times) => {
      element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: times }));
    }, detail);
    // The browser's own click after the pull has gone to the message. This is one that goes to the button.
    await finger(page, button(page, 'Undo'), steps(-60, 0), { lift: false, pause: 30 });
    await click(1);
    expect(await log(page)).toEqual([]);
    await page.mouse.up();
    await click(0);
    expect(await log(page)).toEqual(['undo']);
  });

  test('a switch whose pull the browser takes for scrolling stays as it was', async ({ page }) => {
    await page.goto(`${PARTS}/controls`);
    const control = page.getByRole('switch', { name: 'On the menu' });
    await expect(control).toBeVisible();
    await control.evaluate((element) => {
      const { left, top } = element.getBoundingClientRect();
      const send = (type: string, dx: number) => element.dispatchEvent(new PointerEvent(type, {
        bubbles: true, isPrimary: true, pointerId: 1, clientX: left + 20 + dx, clientY: top + 30,
      }));
      // No real finger is down, so there is none to hold.
      element.setPointerCapture = () => {};
      send('pointerdown', 0);
      send('pointermove', 17);
      send('pointercancel', 17);
    });
    await expect(control).not.toBeChecked();
    expect(await log(page)).toEqual([]);
    expect(await control.getAttribute('data-dragged')).toBeNull();
  });

  test('a panel whose pull is interrupted comes back', async ({ page }) => {
    await page.goto(`${PARTS}/parts`);
    await button(page, 'Open sheet').tap();
    await arrived(page);
    const panel = page.locator('dialog [data-panel]');
    const place = await box(panel);
    await touch(button(page, 'Next sheet'), [20, place.height * 0.5]);
    expect((await box(panel)).y - place.y).toBeGreaterThan(place.height * 0.3);
    await page.waitForTimeout(150);
    await lift(page, 'touchcancel');
    await expect.poll(async () => (await box(panel)).y).toBeCloseTo(place.y, 0);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('a panel closed above the keyboard leaves from there, though the keyboard goes at once', async ({ page }) => {
    await imitateSafari(page);
    await page.goto(`${PARTS}/long`);
    await button(page, 'Add item').tap();
    await arrived(page);
    await page.getByLabel('Field 1').focus();
    await keyboard(page, 409, 60);
    await arrived(page);
    const place = await box(page.locator('dialog [data-panel]'));
    const movement = await hold(page);
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('dialog [aria-label=Close]')!.click();
      setTimeout(() => (window.visualViewport as unknown as { set(height: number, offset: number): void }).set(0, 0));
    });
    await movement.begun(({ target }) => /panel/.test(target));
    await page.waitForTimeout(100);
    const at = await box(page.locator('[popover][data-leaving] [data-part=panel]'));
    expect([at.y, at.height].map(Math.round)).toEqual([place.y, place.height].map(Math.round));
    await movement.go();
  });
});

test.describe('what appears because she leaves a field waits for her tap', () => {
  const HARNESS = `http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 10}`;
  const dialog = (page: Page) => page.getByRole('dialog');

  type Case = [name: string, open: (page: Page) => Promise<void>, field: (page: Page) => Locator, error: RegExp, press: (page: Page) => Locator, done: (page: Page) => Promise<void>];
  const cake = async (page: Page) => {
    await page.goto('/');
    await card(page, 'Basque cheesecake').tap();
    await expect(page.getByLabel('What will you charge?')).toBeEditable();
  };
  const gone = (page: Page) => expect(dialog(page)).toHaveCount(0);
  const CASES: Case[] = [
    ['the ingredient form: Close', async (page) => { await page.goto('/pantry'); await button(page, 'Add ingredient').tap(); },
      (page) => page.getByLabel('What did you pay?'), /Enter what you paid/, (page) => dialog(page).getByRole('button', { name: 'Close' }), gone],
    ['usual costs: Close', async (page) => { await page.goto('/settings'); await page.getByRole('main').getByRole('button', { name: /usual costs/i }).tap(); },
      (page) => dialog(page).getByLabel('Box'), /Enter/, (page) => dialog(page).getByRole('button', { name: 'Close' }), gone],
    ['the hourly rate: usual costs, below it', async (page) => { await page.goto('/settings'); },
      (page) => page.getByLabel('Your hourly rate'), /Enter/, (page) => page.getByRole('main').getByRole('button', { name: /usual costs/i }), (page) => expect(dialog(page)).toBeVisible()],
    ['scaling: Close', async (page) => { await cake(page); await button(page, 'More actions').tap(); await arrived(page); await page.waitForTimeout(400); await dialog(page).getByRole('button', { name: /^Scale/ }).tap(); },
      (page) => dialog(page).getByRole('textbox').first(), /Enter/, (page) => dialog(page).getByRole('button', { name: 'Close' }), gone],
    ['a recipe: the amount of a row, below the tin', async (page) => { await cake(page); await page.getByRole('link', { name: 'Edit recipe' }).tap(); await expect(page.locator('[data-row]').first()).toBeVisible(); },
      (page) => page.getByLabel('Tin size'), /Enter/, (page) => page.locator('[data-row]').nth(1).getByRole('button'), (page) => expect(page.locator('[data-row]').nth(1).getByRole('textbox')).toBeFocused()],
  ];

  for (const [name, open, field, error, press, done] of CASES) {
    for (const how of ['held down', 'a quick finger'] as const) {
      test(`${name}, ${how}`, async ({ her: { page, client } }) => {
        const chromium = page.context().browser()!.browserType().name() === 'chromium';
        test.skip(how === 'a quick finger' && !chromium, 'needs a real finger');
        await seed(client, 'sample');
        await open(page);
        await expect(field(page)).toBeVisible();
        await arrived(page);
        await page.waitForTimeout(400);
        await field(page).fill('abc');
        await expect(field(page)).toBeFocused();
        const [x, y] = await middle(press(page));
        if (how === 'a quick finger') await slide(page, x, y, 0, 0);
        else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.waitForTimeout(150);
          // Nothing has moved, and nothing is said yet.
          expect((await middle(press(page)))[1]).toBeCloseTo(y, 0);
          await expect(page.getByText(error)).toHaveCount(0);
          await page.mouse.up();
        }
        await done(page);
      });
    }
  }

  const form = async (page: Page, client: SupabaseClient) => {
    await seed(client, 'sample');
    await page.goto(`${HARNESS}/?ingredient`);
    await expect(page.getByText('Can save')).toBeVisible({ timeout: 15_000 });
    await button(page, 'Change flour').tap();
    await arrived(page);
    await page.waitForTimeout(400);
    await page.getByLabel('What did you pay?').fill('abc');
    return page.getByText('Enter what you paid.');
  };

  test('she slides off the button: nothing is pressed, and the message comes', async ({ her: { page, client } }) => {
    const message = await form(page, client);
    const [x, y] = await middle(dialog(page).getByRole('button', { name: 'Close' }));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 150, y + 200);
    await expect(message).toHaveCount(0);
    await page.mouse.up();
    await expect(message).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByLabel('What did you pay?')).not.toBeFocused();
    // As if she had pressed nothing: a price goes by where she went.
    await expect(dialog(page).getByRole('button', { name: 'Close' })).not.toBeFocused();
  });

  test('by keyboard, and with the phone’s keyboard put away, it comes at once', async ({ her: { page, client } }) => {
    const message = await form(page, client);
    await page.keyboard.press('Tab');
    await expect(message).toBeVisible();
    await page.getByLabel('What did you pay?').fill('');
    await page.getByLabel('What did you pay?').fill('ab');
    await page.getByLabel('What did you pay?').evaluate((input) => (input as HTMLInputElement).blur());
    await expect(message).toBeVisible();
  });

  for (const how of ['held down', 'a quick finger'] as const) {
    for (const name of ['Package', 'Unit']) {
      test(`on to “${name}”, ${how}: it gets the tap, and then the message comes`, async ({ her: { page, client } }) => {
        const chromium = page.context().browser()!.browserType().name() === 'chromium';
        test.skip(how === 'a quick finger' && !chromium, 'needs a real finger');
        const message = await form(page, client);
        const target = page.getByLabel(name, { exact: true });
        const [x, y] = await middle(target);
        // Where the tap ends, before anything has moved.
        await page.evaluate(() => {
          const ends: string[] = [];
          Object.assign(window, { ends });
          for (const type of ['mouseup', 'click']) window.addEventListener(type, (event) => ends.push((event.target as Element).tagName), true);
        });
        const list = chromium && name === 'Unit';
        if (how === 'a quick finger') await slide(page, x, y, 0, 0);
        else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.waitForTimeout(150);
          // Chromium's list opens as the mouse goes down: that tap has counted.
          if (!list) {
            expect((await middle(target))[1]).toBeCloseTo(y, 0);
            await expect(message).toHaveCount(0);
          }
          await page.mouse.up();
        }
        await expect(message).toBeVisible();
        await expect(target).toBeFocused();
        const tag = name === 'Unit' ? 'SELECT' : 'INPUT';
        // Held down, the open list has the mouse from there on.
        if (!list || how === 'a quick finger') for (const end of await page.evaluate(() => (window as unknown as { ends: string[] }).ends)) expect(end).toBe(tag);
        if (list) expect(await target.evaluate((element) => element.matches(':open'))).toBe(true);
        if (name === 'Package') {
          // All of it is selected, as after any tap.
          await page.keyboard.type('5');
          await expect(target).toHaveValue('5');
        }
      });
    }
  }

  test('a list that keeps the end of the tap for itself: the message comes all the same', async ({ her: { page, client } }) => {
    const message = await form(page, client);
    await page.getByLabel('Unit').evaluate((select: HTMLSelectElement) => {
      // A finger is up before the browser makes a mouse of it.
      for (const [Type, name] of [[PointerEvent, 'pointerdown'], [PointerEvent, 'pointerup'], [MouseEvent, 'mousedown']] as const) {
        select.dispatchEvent(new Type(name, { bubbles: true, cancelable: true, detail: 1 }));
      }
      select.focus();
    });
    await expect(message).toBeVisible();
  });

  test('she presses another field and lets go beside it: the message comes, once', async ({ her: { page, client } }) => {
    const message = await form(page, client);
    const [x, y] = await middle(page.getByLabel('Package'));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(100);
    await expect(message).toHaveCount(0);
    await page.mouse.move(x, y - 300);
    await page.mouse.up();
    await expect(message).toBeVisible();
    await expect(page.getByLabel('Package')).toBeFocused();
  });

  /** The cake's page with a price half typed, and how often one is sent. */
  const typing = async (page: Page, client: SupabaseClient) => {
    await seed(client, 'sample');
    const sent = { count: 0 };
    page.on('request', (request) => { if (request.url().includes('save_cake') && request.method() === 'POST') sent.count += 1; });
    await cake(page);
    await arrived(page);
    await page.getByLabel('What will you charge?').fill('72');
    return sent;
  };

  test('she lets go outside the window: the price is saved, once', async ({ her: { page, client } }) => {
    const sent = await typing(page, client);
    const [x, y] = await middle(button(page, 'More actions'));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, -40);
    // Outside a real window there is no click after it. Here there would be one, so this comes first.
    await page.evaluate(() => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
    await expect.poll(() => sent.count).toBe(1);
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(sent.count).toBe(1);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByLabel('What will you charge?')).not.toBeFocused();
  });

  test('a tap on the € or the label of her own field leaves nothing: no save, and she types on', async ({ her: { page, client } }) => {
    const sent = await typing(page, client);
    const price = page.getByLabel('What will you charge?');
    const left = await price.evaluateHandle((input) => {
      const seen: string[] = [];
      input.addEventListener('blur', () => seen.push('left'));
      return seen;
    });
    const { x, y, width, height } = await box(price.locator('..'));
    // At its right end, where the € is.
    await page.mouse.click(x + width - 24, y + height / 2);
    await expect(price).toBeFocused();
    await page.getByText('What will you charge?').click();
    await expect(price).toBeFocused();
    await page.waitForTimeout(400);
    expect(await left.jsonValue()).toEqual([]);
    expect(sent.count).toBe(0);
  });

  test('a press on plain text is the browser’s: she leaves at once, and can mark the words', async ({ her: { page, client } }) => {
    await typing(page, client);
    const words = await box(page.getByText('Your time is already counted in the costs.'));
    await page.mouse.move(words.x + 2, words.y + words.height / 2);
    await page.mouse.down();
    await expect(page.getByLabel('What will you charge?')).not.toBeFocused();
    await page.mouse.move(words.x + words.width / 2, words.y + words.height / 2, { steps: 5 });
    await page.mouse.up();
    // On a phone's screen WebKit marks words only by a long press.
    if (page.context().browser()!.browserType().name() !== 'chromium') return;
    expect(await page.evaluate(() => String(getSelection()).length)).toBeGreaterThan(5);
  });

  test('a tap just outside the panel closes it, though the panel would grow to there', async ({ her: { page, client } }) => {
    await form(page, client);
    const { y } = await box(dialog(page).locator('[data-panel]'));
    await page.mouse.move(200, y - 6);
    await page.mouse.down();
    await page.waitForTimeout(100);
    await page.mouse.up();
    await gone(page);
  });

  test('a price is saved once by the tap that leaves it, and what she tapped happens', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    let saves = 0;
    page.on('request', (request) => { if (request.url().includes('save_cake') && request.method() === 'POST') saves += 1; });
    await cake(page);
    await page.getByLabel('What will you charge?').fill('72');
    await button(page, 'More actions').tap();
    await expect(dialog(page)).toBeVisible();
    await expect.poll(() => saves).toBe(1);
    await page.waitForTimeout(500);
    expect(saves).toBe(1);
    expect((await client.from('cakes').select('my_price').eq('name', 'Basque cheesecake').single()).data).toEqual({ my_price: 72 });
  });
});
