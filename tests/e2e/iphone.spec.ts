// What the owner's iPhone showed (iOS 26, 2026-12-23), and what may never come back.
//
// The keyboard is imitated (safari.ts), and the first imitation only confirmed what Fofa believed about
// Safari. So here Safari is wrong: about how far it has pushed the page up, about how high the keyboard
// is, late, or silent. Whatever it says, nothing may lie over the field she is in.
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { imitateSafari, keyboard } from './safari';
import { arrived, expect, seed, test } from './session';

test.beforeEach(({}, info) => test.skip(!['phone', 'iphone'].includes(info.project.name), 'an iPhone'));
test.use({ viewport: { width: 440, height: 894 } });

const COVERED = 409;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });

/** So many that the pantry can be searched. */
async function many(client: SupabaseClient) {
  const { error } = await client.from('ingredients').insert(['Salt', 'Lemons', 'Almonds', 'Honey', 'Yeast', 'Oats', 'Milk', 'Mint', 'Figs']
    .map((name) => ({ name, price: 1, amount: 1, unit: 'kg', note: '' })));
  if (error) throw error;
}

/** Where the bar stands on the page, the field in use, and whatever stays on the screen while she scrolls and lies over that field. */
const places = (page: Page) => page.evaluate(() => {
  const field = document.activeElement!;
  const box = (field.closest('[data-field]') ?? field).getBoundingClientRect();
  const bar = document.querySelector('[data-bar]')!.getBoundingClientRect();
  const over = [...document.querySelectorAll('body *')].filter((element) => {
    const { position, visibility, opacity, display } = getComputedStyle(element);
    if (!['fixed', 'sticky'].includes(position) || visibility === 'hidden' || display === 'none' || opacity === '0' || element.contains(field)) return false;
    // What a holder without a colour of its own shows are its children.
    return [element, ...element.querySelectorAll('*')].some((part) => {
      const { top, bottom, left, right, width, height } = part.getBoundingClientRect();
      return width > 1 && height > 1 && top < box.bottom && bottom > box.top && left < box.right && right > box.left;
    });
  }).map((element) => element.outerHTML.slice(0, 90));
  return { field: field.tagName, bar: Math.round(bar.top + window.scrollY), barShown: bar.bottom > 0, top: Math.round(box.top), over };
});

const WRONG: [name: string, so: number, how: Parameters<typeof keyboard>[3]][] = [0, 60, 130, 300].flatMap((offset) => [
  [`pushed up by ${offset}`, offset, {}],
  [`pushed up by ${offset}, and told that it isn’t`, offset, { says: { offset: 0 } }],
  [`pushed up by ${offset}, and told nothing`, offset, { quiet: true }],
  [`not pushed up, and told ${offset}`, 0, { says: { offset } }],
] as [string, number, Parameters<typeof keyboard>[3]][]).concat([
  ['told that the keyboard is 100 px higher than it is', 60, { says: { height: COVERED + 100 } }],
  ['told that it is 100 px lower', 60, { says: { height: COVERED - 100 } }],
]);

test.describe('while she types, nothing stands loose on the page', () => {
  test('in a recipe, whatever Safari says about the keyboard', async ({ her: { page, client } }) => {
    test.setTimeout(120_000);
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    await page.goto('/cakes/new');
    const fields = [page.getByRole('textbox', { name: 'Cake', exact: true }), page.getByLabel('Your hours'), page.getByRole('combobox')];
    await fields[0]!.waitFor();
    for (const [name, offset, how] of WRONG) {
      for (const field of fields) {
        for (const scrolled of [0, 120]) {
          await page.evaluate(() => (document.activeElement as HTMLElement).blur());
          await keyboard(page, 0);
          await page.evaluate((top) => window.scrollTo(0, top), scrolled);
          await field.focus();
          await keyboard(page, COVERED, offset, how);
          const now = await places(page);
          expect(now, `${name}, ${scrolled} px scrolled`).toMatchObject({ bar: 0, over: [] });
          // And when she scrolls on, the bar goes with the page.
          await page.evaluate(() => window.scrollBy(0, 90));
          await page.waitForTimeout(50);
          expect(await places(page), `${name}, scrolled on`).toMatchObject({ bar: 0, over: [] });
        }
      }
    }
  });

  test('the bar goes and comes back without moving anything, and stays when nothing is typed', async ({ her: { page, client } }) => {
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    await page.goto('/cakes/new');
    const hours = page.getByLabel('Your hours');
    await hours.waitFor();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.addStyleTag({ content: '#root { min-height: 1500px; }' });
    await page.evaluate(() => window.scrollTo(0, 60));
    await page.waitForTimeout(100);
    const top = async () => (await hours.boundingBox())!.y;
    const before = await top();
    const bar = page.locator('[data-bar]');
    expect((await bar.boundingBox())!.y).toBeCloseTo(0, 0);
    await hours.focus({});
    await page.waitForTimeout(100);
    expect(await top()).toBeCloseTo(before, 0);
    expect((await bar.boundingBox())!.y).toBeCloseTo(-60, 0);
    await keyboard(page, COVERED, 60);
    expect(await top()).toBeCloseTo(before, 0);
    await hours.blur();
    await keyboard(page, 0);
    expect(await top()).toBeCloseTo(before, 0);
    expect((await bar.boundingBox())!.y).toBeCloseTo(0, 0);
  });

  test('while she searches, every match can be tapped, and the last ones scrolled to', async ({ her: { page, client } }) => {
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    await page.goto('/cakes/new');
    const search = page.getByRole('combobox');
    await search.waitFor();
    await search.focus();
    await keyboard(page, COVERED, 130, { says: { offset: 0 } });
    const options = page.getByRole('option');
    await expect(options).toHaveCount(6);
    const free = await options.evaluateAll((all) => all.map((option) => {
      const { left, top, width, height } = option.getBoundingClientRect();
      return option.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    }));
    expect(free).toEqual(Array(6).fill(true));
    // Four of them above the keyboard at once.
    const fourth = (await options.nth(3).boundingBox())!;
    expect(fourth.y + fourth.height).toBeLessThan(894 - COVERED - 60);
  });

  test('Safari puts the search in the middle a moment later, and it goes to the top once more, unless she touches the screen', async ({ her: { page, client } }) => {
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    await page.goto('/cakes/new');
    const search = page.getByRole('combobox');
    await search.waitFor();
    const top = async () => (await search.boundingBox())!.y;
    for (const touched of [false, true]) {
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await keyboard(page, 0);
      await search.focus();
      await page.waitForTimeout(50);
      const place = await top();
      expect(place).toBeLessThan(40);
      if (touched) await page.evaluate(() => { window.dispatchEvent(new Event('touchstart')); });
      await page.evaluate(() => window.scrollBy(0, -150));
      await page.waitForTimeout(300);
      if (touched) expect(await top()).toBeGreaterThan(place + 100);
      else expect(await top()).toBeCloseTo(place, 0);
    }
  });

  test('Save is at the end of the recipe meanwhile, and one tap saves', async ({ her: { page, client } }) => {
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    await page.goto('/cakes/new');
    const name = page.getByRole('textbox', { name: 'Cake', exact: true });
    await name.waitFor();
    const end = page.getByRole('region', { name: 'So far' });
    await name.blur();
    await expect(end.getByRole('button')).toHaveCount(0);
    await page.getByRole('combobox').fill('butter');
    await page.getByRole('combobox').press('Enter');
    await page.getByLabel('Amount of', { exact: false }).fill('200');
    await name.focus();
    await keyboard(page, COVERED, 60, { says: { offset: 0 } });
    await name.fill('Test cake');
    const save = end.getByRole('button', { name: 'Save' });
    await expect(save).toBeVisible();
    // Right after the costs.
    const costs = (await page.getByText('Costs for this cake').boundingBox())!;
    const at = (await end.boundingBox())!;
    expect(at.y).toBeGreaterThan(costs.y);
    expect(at.y - costs.y).toBeLessThan(160);
    await save.tap();
    await expect(heading(page, 'Test cake')).toBeVisible();
  });

  test('a price, with what she keeps in sight below it', async ({ her: { page, client } }) => {
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    await page.goto('/');
    await page.getByRole('main').getByRole('link').filter({ hasText: 'Basque cheesecake' }).tap();
    const price = page.getByLabel('What will you charge?');
    await price.waitFor();
    await arrived(page);
    for (const [name, offset, how] of WRONG) {
      await price.focus();
      await keyboard(page, COVERED, offset, how);
      expect(await places(page), name).toMatchObject({ bar: 0, over: [] });
      const { top } = await places(page);
      expect(top).toBeGreaterThanOrEqual(0);
      const keep = (await page.getByRole('region', { name: 'What you keep' }).boundingBox())!;
      expect(keep.y + keep.height).toBeLessThan(894 - COVERED);
      await price.blur();
      await keyboard(page, 0);
    }
  });

  test('searching a list: neither the bar nor a message lies over the search', async ({ her: { page, client } }) => {
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    await many(client);
    await page.goto('/pantry');
    const search = page.getByLabel('Find an ingredient');
    await search.waitFor();
    for (const [name, offset, how] of WRONG) {
      await search.focus();
      await keyboard(page, COVERED, offset, how);
      expect(await places(page), name).toMatchObject({ bar: 0, over: [] });
      await search.blur();
      await keyboard(page, 0);
    }
  });

  test('what a message offers waits until she has typed', async ({ page }) => {
    await imitateSafari(page, { standalone: true });
    await page.clock.install();
    await page.goto(`http://localhost:${Number(process.env.E2E_PORT ?? 5174) + 1}/edit`);
    const field = page.getByLabel('Amount of flour');
    await field.waitFor();
    await button(page, 'Check').tap();
    const message = page.getByText('Checked');
    await expect(message).toBeVisible();
    await field.focus();
    await page.clock.runFor(30_000);
    await expect(message).toHaveCount(1);
    // In the bar, and gone with it when she scrolls.
    const y = async () => (await message.boundingBox())!.y;
    const before = await y();
    await page.evaluate(() => window.scrollBy(0, 100));
    expect(Math.abs(await y() - before + 100)).toBeLessThan(3);
    await field.blur();
    await page.clock.runFor(2_000);
    expect(Math.abs(await y() - before)).toBeLessThan(3);
    await page.clock.runFor(30_000);
    await expect(message).toHaveCount(0);
  });
});

test.describe('selecting', () => {
  test('with a finger only fields can be selected', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    for (const path of ['/cakes/new', '/pantry', '/settings']) {
      await page.goto(path);
      await page.getByRole('heading', { level: 1 }).waitFor();
      if (path === '/pantry') await button(page, 'Add ingredient').first().tap();
      // What the browser goes by, wherever she presses.
      const wrong = await page.evaluate(() => [...document.querySelectorAll('body, body *')].filter((element) => {
        if (element.closest('svg') || element.getClientRects().length === 0) return false;
        const style = getComputedStyle(element);
        const may = (style.userSelect || style.webkitUserSelect) === 'text';
        return may !== element.matches('input, textarea') && element.matches('input:not([type=checkbox]):not([type=file]), textarea, p, h1, h2, label, dt, dd, span');
      }).map((element) => element.outerHTML.slice(0, 80)));
      expect(wrong, path).toEqual([]);
    }
  });

  test('opening a panel ends a selection on the page', async ({ her: { page } }) => {
    await page.goto('/pantry');
    await button(page, 'Add ingredient').first().waitFor();
    await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('h1')!);
      getSelection()!.addRange(range);
      getSelection()!.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
    });
    expect(await page.evaluate(() => getSelection()!.isCollapsed)).toBe(false);
    await page.evaluate(() => [...document.querySelectorAll('button')].find((one) => one.textContent === 'Add ingredient')!.click());
    await expect(page.getByRole('dialog')).toBeVisible();
    // The cursor in the field is none.
    expect(await page.evaluate(() => getSelection()!.isCollapsed || document.activeElement!.matches('input'))).toBe(true);
    expect(await page.evaluate(() => getSelection()!.containsNode(document.querySelector('h1')!, true))).toBe(false);
  });
});

test.describe('a panel she types in', () => {
  const dialog = (page: Page) => page.getByRole('dialog');
  const FORMS: [name: string, open: (page: Page) => Promise<unknown>][] = [
    ['an ingredient', async (page) => {
      await page.goto('/pantry');
      await page.getByRole('button').filter({ hasText: 'White sugar 1 kg' }).tap();
    }],
    ['a new ingredient', async (page) => {
      await page.goto('/pantry');
      await button(page, 'Add ingredient').first().tap();
    }],
    ['the usual costs', async (page) => {
      await page.goto('/settings');
      await page.getByRole('button', { name: /usual costs/i }).tap();
    }],
    ['scaling', async (page) => {
      await page.goto('/');
      await page.getByRole('main').getByRole('link').filter({ hasText: 'Basque cheesecake' }).tap();
      await button(page, 'More actions').tap();
      await dialog(page).getByRole('button', { name: /^Scale/ }).tap();
    }],
    ['weight and description', async (page) => {
      await page.goto('/menu');
      await page.getByRole('main').getByRole('button').filter({ hasText: 'Basque cheesecake' }).first().tap();
    }],
  ];

  /** The panel, the field in use with its label, and the last button, on the screen. */
  const at = (page: Page) => page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>('dialog[open] [data-panel]')!;
    const field = document.activeElement as HTMLInputElement;
    const { top, bottom } = field.getBoundingClientRect();
    const save = [...panel.querySelectorAll('button')].findLast((one) => one.textContent !== '' && one.getClientRects().length > 0)!;
    const over = [...panel.querySelectorAll('*')].filter((one) => ['fixed', 'sticky'].includes(getComputedStyle(one).position)).length;
    const parts = [...panel.children].map((part) => part.getBoundingClientRect());
    return {
      panel: [panel.getBoundingClientRect().top, panel.getBoundingClientRect().bottom].map(Math.round),
      // From its label on.
      field: [Math.min(top, field.labels?.[0]?.getBoundingClientRect().top ?? top), bottom],
      save: save.getBoundingClientRect().bottom, saveTop: save.getBoundingClientRect().top,
      // Its parts follow one another, so none lies over the next.
      loose: over + parts.filter((part, index) => index > 0 && part.top < parts[index - 1]!.bottom - 1).length,
      behind: window.scrollY,
    };
  });
  /** With a finger. */
  const pull = (page: Page, by: number) => page.evaluate((by) => {
    window.dispatchEvent(new Event('touchstart'));
    document.querySelector('dialog[open] [data-panel]')!.scrollTop += by;
  }, by);

  /**
   * As Safari on iOS 26.5 does it (seen with tests/ios): it pushes the page up, and what the page hears of
   * that is that it has been scrolled.
   */
  const push = (page: Page, by: number) => page.evaluate((by) => window.scrollBy(0, by), by);
  const settled = async (page: Page) => {
    await page.waitForTimeout(500);
    await arrived(page);
  };

  for (const [name, open] of FORMS) {
    test(`${name}: every field and Save can be reached, whatever Safari says or does`, async ({ her: { page, client } }) => {
      test.setTimeout(240_000);
      const errors: string[] = [];
      page.on('pageerror', ({ message }) => errors.push(message));
      await imitateSafari(page, { standalone: true });
      await seed(client, 'sample');
      await open(page);
      const fields = dialog(page).locator('input:not([type=date]), textarea');
      await fields.first().waitFor();
      await arrived(page);
      await page.addStyleTag({ content: '#root { min-height: 1600px; }' });
      const count = await fields.count();
      // Without the keyboard.
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await settled(page);
      const rest = await at(page).catch(() => null);
      const place = (await page.locator('dialog[open] [data-panel]').boundingBox())!;
      const { behind } = rest!;
      for (const [index, [wrong, offset, how]] of WRONG.entries()) {
        for (let one = 0; one < count; one += 1) {
          // Also when she is in it already.
          await fields.nth(one).evaluate((field: HTMLElement) => { field.blur(); field.focus(); });
          await keyboard(page, COVERED, 0, { ...how, says: { offset, ...how?.says } });
          await push(page, offset);
          await settled(page);
          const now = await at(page);
          const what = `${wrong}, field ${one + 1}`;
          // The page behind is where it was, and the panel reaches from the message's room to the bottom at most.
          expect(now.behind, what).toBe(behind);
          expect(now.panel[1], what).toBe(894);
          expect(now.panel[0], what).toBeGreaterThanOrEqual(88);
          expect(now.panel[0], what).toBeLessThanOrEqual(Math.round(place.y));
          expect(now.loose, what).toBe(0);
          // With its label, above the keyboard.
          expect(now.field[0], what).toBeGreaterThanOrEqual(now.panel[0]! - 1);
          expect(now.field[1], what).toBeLessThan(894 - COVERED);
        }
        // She scrolls down and up again, and meanwhile the numbers change.
        const { panel } = await at(page);
        for (const by of [150, 2000, -2000]) {
          await pull(page, by);
          await page.evaluate(([says, quiet]) => {
            const view = window.visualViewport as unknown as { so: object; set(so: object, says: object, quiet: boolean): void };
            view.set({ ...view.so }, says as object, quiet as boolean);
          }, [{ height: COVERED - Math.abs(by) % 60, offset: Math.abs(by) % 330 }, index % 4 === 0] as const);
          await page.waitForTimeout(60);
          const now = await at(page);
          expect(now.panel, `${wrong}, scrolled by ${by}`).toEqual(panel);
          expect(now.behind).toBe(behind);
          if (by !== 2000) continue;
          expect(now.save, wrong).toBeLessThan(894 - COVERED);
          expect(now.saveTop, wrong).toBeGreaterThan(now.panel[0]!);
        }
      }
      // The keyboard goes: the panel is as it was before she typed, at the bottom, and shows its title.
      await fields.nth(count - 1).focus();
      await keyboard(page, COVERED, 130, { quiet: true });
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await keyboard(page, 0, 0, { quiet: true });
      await page.waitForTimeout(1200);
      await arrived(page);
      const panel = page.locator('dialog[open] [data-panel]');
      expect(await panel.boundingBox()).toEqual(place);
      expect(await panel.evaluate((element) => [element.hasAttribute('data-over'), element.scrollTop, element.querySelector('[data-body]')!.scrollTop])).toEqual([false, 0, 0]);
      expect(errors).toEqual([]);
    });
  }

  test('a field that gets the focus as the panel opens is in its place in that moment: Safari measures it then', async ({ her: { page } }) => {
    await imitateSafari(page, { standalone: true });
    await page.addInitScript(() => {
      const seen: number[] = [];
      Object.assign(window, { seen });
      const { focus } = HTMLElement.prototype;
      HTMLElement.prototype.focus = function measured(options) {
        if (this.matches('dialog :is(input, textarea)')) seen.push(this.getBoundingClientRect().top);
        focus.call(this, options);
      };
    });
    await FORMS[1]![1](page);
    const field = page.getByRole('textbox', { name: 'Ingredient', exact: true });
    await expect(field).toBeFocused();
    // Where it stands without a keyboard.
    await field.evaluate((element: HTMLElement) => element.blur());
    await settled(page);
    const [seen, top] = [await page.evaluate(() => (window as unknown as { seen: number[] }).seen), (await field.boundingBox())!.y];
    expect(seen.length).toBeGreaterThan(0);
    for (const one of seen) expect(one).toBeCloseTo(top, 0);
  });

  test('opened over a page that is pushed up already, its title can be reached', async ({ her: { page } }) => {
    await imitateSafari(page, { standalone: true });
    // Safari counts from the upper edge of what can be seen: so the panel begins above it.
    await page.addInitScript(() => {
      const real = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function pushed() {
        const { x, y, width, height } = real.call(this);
        return new DOMRect(x, this.closest('dialog') ? y - 300 : y, width, height);
      };
    });
    await FORMS[1]![1](page);
    await expect(page.getByRole('textbox', { name: 'Ingredient', exact: true })).toBeFocused();
    await settled(page);
    await pull(page, -2000);
    const now = await page.evaluate(() => {
      const panel = document.querySelector('dialog[open] [data-panel]')!;
      return [panel.getBoundingClientRect().top, panel.querySelector('h2')!.getBoundingClientRect().top - panel.getBoundingClientRect().top];
    });
    expect(now[0]).toBeGreaterThanOrEqual(0);
    expect(now[1]).toBeGreaterThan(0);
  });

  test('pushed while it still rises, it doesn’t grow over the edge', async ({ her: { page } }) => {
    await imitateSafari(page, { standalone: true });
    await page.goto('/pantry');
    await button(page, 'Add ingredient').first().waitFor();
    await page.addStyleTag({ content: '#root { min-height: 2400px; }' });
    await button(page, 'Add ingredient').first().tap();
    await page.evaluate(() => {
      document.getAnimations().forEach((animation) => { animation.pause(); animation.currentTime = 60; });
      window.scrollBy(0, 600);
    });
    await page.waitForTimeout(100);
    await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
    await settled(page);
    const { panel, behind } = await at(page);
    expect(panel).toEqual([88, 894]);
    expect(behind).toBe(0);
  });

  test('closed with the keyboard still open, the navigation is there again', async ({ her: { page } }) => {
    const errors: string[] = [];
    page.on('pageerror', ({ message }) => errors.push(message));
    await imitateSafari(page, { standalone: true });
    await FORMS[1]![1](page);
    await arrived(page);
    await keyboard(page, COVERED);
    await button(page, 'Close').tap();
    await expect(dialog(page)).toHaveCount(0);
    await keyboard(page, 0);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Menu' }).tap();
    await expect(heading(page, 'Menu')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('one without a field is as high as what it holds, and stays at the bottom', async ({ her: { page, client } }) => {
    await imitateSafari(page, { standalone: true });
    await seed(client, 'sample');
    for (const [path, open] of [['cake', 'More actions'], ['cake', /ticket/i], ['/menu', /^Make .*posters?$/]] as const) {
      await page.goto(path === 'cake' ? '/' : path);
      if (path === 'cake') await page.getByRole('main').getByRole('link').filter({ hasText: 'Basque cheesecake' }).tap();
      await page.getByRole('button', { name: open }).first().tap();
      const panel = dialog(page).locator('[data-panel]');
      await expect(panel).toBeVisible();
      await arrived(page);
      expect(await panel.getAttribute('data-over')).toBeNull();
      const { y, height } = (await panel.boundingBox())!;
      expect(Math.round(y + height)).toBe(894);
      expect(y).toBeGreaterThanOrEqual(80);
    }
  });

  test('from one field to the next it stays where it is, though nothing says that the keyboard does', async ({ her: { page } }) => {
    await imitateSafari(page, { standalone: true });
    await FORMS[1]![1](page);
    await arrived(page);
    await page.getByLabel('Package').focus();
    await keyboard(page, COVERED, 0, { quiet: true, says: { height: 0 } });
    const tops = await page.evaluate(async () => {
      const panel = document.querySelector('dialog[open] [data-panel]')!;
      const tops: number[] = [];
      const field = document.querySelector<HTMLElement>('dialog[open] input[autocomplete=off][enterkeyhint]')!;
      (document.activeElement as HTMLElement).blur();
      field.focus();
      for (let frame = 0; frame < 20; frame += 1) {
        tops.push(Math.round(panel.getBoundingClientRect().top));
        await new Promise(requestAnimationFrame);
      }
      return tops;
    });
    expect(new Set(tops).size).toBe(1);
  });

  test('its shade reaches the strip behind the clock', async ({ her: { page } }) => {
    await imitateSafari(page, { standalone: true });
    await FORMS[1]![1](page);
    await arrived(page);
    // What iOS 26 finds at the middle of the upper edge, and takes the colour of: see Sheet.module.css.
    const found = await page.evaluate(() => {
      const shade = document.querySelector<HTMLElement>('dialog [data-part=shade]')!;
      const style = document.createElement('style');
      style.textContent = '* { pointer-events: auto !important; }';
      document.head.append(style);
      const top = document.elementFromPoint(220, 2)!;
      style.remove();
      const { position, backgroundColor } = getComputedStyle(top);
      return { inShade: shade.contains(top), position, backgroundColor, width: top.clientWidth, higher: top.clientHeight > 10 };
    });
    expect(found).toEqual({ inShade: true, position: 'fixed', backgroundColor: 'rgba(58, 15, 34, 0.45)', width: 440, higher: true });
    // And no seam between the two pieces.
    const picture = (await page.screenshot({ clip: { x: 0, y: 6, width: 4, height: 12 }, scale: 'css' })).toString('base64');
    const rows = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const pen = new OffscreenCanvas(4, 12).getContext('2d')!;
      pen.drawImage(image, 0, 0);
      return Array.from({ length: 12 }, (_, y) => [...pen.getImageData(2, y, 1, 1).data]);
    }, picture);
    // A picture of one colour is drawn with a grain of one step.
    expect(rows.filter((row) => row.some((part, index) => Math.abs(part - rows[0]![index]!) > 1))).toEqual([]);
  });

  test('pulled down from its top it closes, and scrolled down it only scrolls', async ({ her: { page } }) => {
    await imitateSafari(page, { standalone: true });
    await FORMS[1]![1](page);
    await arrived(page);
    await page.getByLabel('Shop or brand').focus();
    await keyboard(page, COVERED, 130, { quiet: true });
    const panel = dialog(page).locator('[data-panel]');
    await pull(page, 100);
    await page.waitForTimeout(500);
    /** A finger on plain content, moved down by 40 px: whether the panel follows it. */
    const follows = () => panel.evaluate((element) => {
      const target = element.querySelector('[data-body] > *')!;
      const send = (type: string, y: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        const finger = { identifier: 1, clientX: 200, clientY: y, target };
        Object.assign(event, { touches: type === 'touchend' ? [] : [finger], changedTouches: [finger] });
        target.dispatchEvent(event);
      };
      send('touchstart', 200);
      send('touchmove', 220);
      send('touchmove', 240);
      const { transform } = getComputedStyle(element);
      send('touchend', 240);
      return transform !== 'none';
    });
    expect(await follows()).toBe(false);
    await panel.evaluate((element) => element.scrollTo(0, 0));
    expect(await follows()).toBe(true);
  });
});

test.describe('the top of the screen stands still while screens change', () => {
  interface Frame { at: number; top: number[][]; head: number[][] }

  /** Colours of the uppermost strip, and at both edges of the head, in each frame of a change. */
  async function frames(page: Page, change: () => Promise<unknown>): Promise<Frame[]> {
    await page.evaluate(() => {
      const start = document.startViewTransition.bind(document);
      const held = { transition: null as ViewTransition | null };
      Object.assign(window, { held });
      document.startViewTransition = ((update: () => void) => {
        held.transition = start(update);
        void held.transition.ready.then(() => document.getAnimations().forEach((animation) => {
          if (!(animation.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition')) return;
          animation.pause();
          animation.currentTime = 0;
        }));
        return held.transition;
      }) as typeof document.startViewTransition;
    });
    await change();
    await page.waitForFunction(() => document.getAnimations().some((one) => (one.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition') && one.playState === 'paused'));
    const taken: Frame[] = [];
    for (let at = 0; at <= 300; at += 15) {
      await page.evaluate((time) => {
        document.getAnimations().forEach((animation) => {
          if (animation.playState === 'paused') animation.currentTime = Math.min(time, Number(animation.effect!.getComputedTiming().endTime) - 0.01);
        });
      }, at);
      const picture = (await page.screenshot({ clip: { x: 0, y: 0, width: 440, height: 110 }, scale: 'css' })).toString('base64');
      const colours = await page.evaluate(async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        pen.drawImage(image, 0, 0);
        const at = (x: number, y: number) => [...pen.getImageData(x, y, 1, 1).data].slice(0, 3);
        // No word ever comes to the very top. Below the row of white buttons only words pass by, darker than the head.
        return {
          top: Array.from({ length: 44 }, (_, index) => index * 10 + 2).flatMap((x) => [0, 3, 7].map((y) => at(x, y))),
          head: [1, 5, 434, 438].flatMap((x) => [60, 100].map((y) => at(x, y))),
        };
      }, picture);
      taken.push({ at, ...colours });
    }
    await page.evaluate(() => {
      document.getAnimations().forEach((animation) => { if (animation.playState === 'paused') animation.finish(); });
      return (window as unknown as { held: { transition: ViewTransition } }).held.transition.finished;
    });
    return taken;
  }
  const PINK = [255, 230, 236];
  /** Colours that aren't between the two, and in the head those that are lighter than both. */
  const wrong = (taken: Frame[], one: number[], other: number[]) => taken.flatMap(({ at, top, head }) => [
    ...top.filter((colour) => colour.some((part, index) => part < Math.min(one[index]!, other[index]!) - 2)),
    ...[...top, ...head].filter((colour) => colour.some((part, index) => part > Math.max(one[index]!, other[index]!) + 2)),
  ].map((colour) => `${at} ms: ${colour}`));

  test('from one pink head to another it is pink in every frame', async ({ her: { page, client } }) => {
    test.setTimeout(90_000);
    await seed(client, 'sample');
    await page.goto('/');
    await expect(heading(page, 'Cakes')).toBeVisible();
    await page.waitForTimeout(500);
    test.skip(!await page.evaluate(() => 'startViewTransition' in document), 'no movement between screens');
    const tab = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).tap();
    for (const [name, change] of [
      ['a tab', () => tab('Pantry')], ['another tab', () => tab('Menu')], ['the first tab', () => tab('Cakes')],
      ['to Settings', () => button(page, 'Settings').tap()], ['back', () => button(page, 'Back').tap()],
      ['to a new cake', () => page.getByRole('link', { name: 'Add cake' }).first().tap()], ['Cancel', () => button(page, 'Cancel').tap()],
    ] as const) {
      const taken = await frames(page, change);
      expect(wrong(taken, PINK, PINK), name).toEqual([]);
      await page.waitForTimeout(200);
    }
  });

  test('to a cake and back it goes from the one colour to the other, and is never lighter than both', async ({ her: { page, client } }) => {
    test.setTimeout(90_000);
    await seed(client, 'sample');
    await page.goto('/');
    const card = page.getByRole('main').getByRole('link').filter({ hasText: 'Basque cheesecake' });
    await card.waitFor();
    await page.waitForTimeout(500);
    test.skip(!await page.evaluate(() => 'startViewTransition' in document), 'no movement between screens');
    for (const change of [() => card.tap(), () => button(page, 'Back').tap()]) {
      const taken = await frames(page, change);
      const [from, to] = [PINK, await page.evaluate(() => {
        const probe = document.createElement('i');
        document.body.append(probe);
        probe.style.color = 'var(--tint-apricot)';
        const colour = getComputedStyle(probe).color.match(/\d+/g)!.map(Number);
        probe.remove();
        return colour;
      })];
      expect(wrong(taken, from!, to)).toEqual([]);
      await page.waitForTimeout(200);
    }
  });

  /** What iOS 26 paints behind the clock when nothing at the top edge tells it: the page's own colour, never its picture. */
  const canvas = (page: Page) => page.evaluate(() => [document.documentElement, document.body].map((element) => getComputedStyle(element).backgroundColor));
  const CLEAR = 'rgba(0, 0, 0, 0)';

  test('the page behind everything has the colour of the head on every screen', async ({ her: { page, client } }) => {
    await seed(client, 'sample');
    for (const path of ['/', '/pantry', '/menu', '/settings', '/settings/deleted', '/cakes/new', '/nowhere']) {
      await page.goto(path);
      await page.getByRole('heading', { level: 1 }).waitFor();
      expect(await canvas(page), path).toEqual(['rgb(255, 230, 236)', CLEAR]);
    }
    await page.goto('/');
    await page.getByRole('main').getByRole('link').filter({ hasText: 'Basque cheesecake' }).tap();
    await page.getByLabel('What will you charge?').waitFor();
    const tint = await page.locator('header').evaluate((header) => getComputedStyle(header).backgroundColor);
    expect(tint).not.toBe('rgb(255, 230, 236)');
    expect(await canvas(page)).toEqual([tint, CLEAR]);
    await button(page, 'Back').tap();
    await expect(heading(page, 'Cakes')).toBeVisible();
    expect(await canvas(page)).toEqual(['rgb(255, 230, 236)', CLEAR]);
  });

  test('and below the head the page is as pale as before, however short it is', async ({ her: { page } }) => {
    await page.goto('/settings/deleted');
    await heading(page, 'Recently deleted').waitFor();
    const picture = (await page.screenshot({ scale: 'css' })).toString('base64');
    const colour = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      pen.drawImage(image, 0, 0);
      return [...pen.getImageData(3, 780, 1, 1).data].slice(0, 3);
    }, picture);
    expect(colour).toEqual([255, 247, 249]);
  });
});

test.describe('the sign-in page', () => {
  test('has no band below, though the phone says the screen is lower than it is', async ({ page }) => {
    // As on the owner's iPhone: `svh` 131 px too small. Here every such unit is.
    await page.route('**/*.css', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll(/100[sd]?vh/g, '763px') });
    });
    await page.goto('/');
    await expect(heading(page, 'Fofa')).toBeVisible();
    await page.waitForTimeout(700);
    const picture = (await page.screenshot({ scale: 'css' })).toString('base64');
    const [top, ...below] = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      pen.drawImage(image, 0, 0);
      return [2, 700, 762, 764, 800, 892].map((y) => [...pen.getImageData(3, y, 1, 1).data].slice(0, 3).join());
    }, picture);
    expect(top).toBe('255,230,236');
    expect(new Set(below)).toEqual(new Set(['255,255,255']));
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(255, 230, 236)');
  });

  test('says what Fofa is for, with no word alone on a line', async ({ page }) => {
    for (const width of [320, 360, 390, 440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      for (const text of ['Know what your cakes are worth.', 'Your recipes and prices come with you to any phone.']) {
        const line = page.getByText(text, { exact: true });
        await expect(line).toBeVisible();
        const lines = await line.evaluate((element) => {
          const node = element.firstChild as Text;
          const rows = new Map<number, number>();
          for (const { index, 0: { length } } of node.data.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + length);
            const top = Math.round(range.getBoundingClientRect().top);
            rows.set(top, (rows.get(top) ?? 0) + 1);
          }
          return [...rows.values()];
        });
        expect(Math.min(...lines), `${text} at ${width}: ${lines}`).toBeGreaterThan(1);
      }
    }
  });
});
