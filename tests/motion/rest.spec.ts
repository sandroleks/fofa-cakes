import { cakes, expect, measure, note, strip, test } from './lab';
const card = (page: any, name = 'Basque cheesecake') => page.getByRole('main').getByRole('link').filter({ hasText: name });

test('start', async ({ her: { page, client }, browserName }) => {
  await cakes(client, 8);
  const slow = async (route: any) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue().catch(() => {}); };
  await page.route('**/rest/v1/**', slow);
  await page.addInitScript(() => { const w = window as any; w.seen = []; let was = ''; const go = () => { const m = document.querySelector('main'); const s = m ? `${(document.querySelector('h1')?.textContent ?? '')} / ${m.textContent!.slice(0, 24)} / ${m.querySelectorAll('li').length} rows` : 'nothing'; if (s !== was) { w.seen.push(`${Math.round(performance.now())} ms: ${s}`); was = s; } requestAnimationFrame(go); }; requestAnimationFrame(go); });
  await page.goto('/');
  await card(page).waitFor();
  note(browserName, 'first start, answers after 1,5 s', (await page.evaluate(() => (window as any).seen)).map((s: string) => s.replace(/Signed in.*?(?= \/)/, 'Signed in…')));
  await page.waitForTimeout(1500);
  await page.reload();
  await card(page).waitFor();
  await page.waitForTimeout(300);
  note(browserName, 'second start, cached', await page.evaluate(() => (window as any).seen));
});

test('sign in', async ({ page, browserName, browser }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Google/ }).waitFor();
  const r = await page.evaluate(() => document.getAnimations().map((a: any) => [a.animationName, a.effect.getTiming().duration, a.effect.getTiming().delay]));
  note(browserName, 'sign in', r);
  await page.evaluate(() => { const go = () => { document.querySelectorAll('svg').forEach((s) => { s.style.animationName = 'none'; }); requestAnimationFrame(() => document.querySelectorAll('svg').forEach((s) => { s.style.animationName = ''; })); }; (window as any).again = go; });
  await strip(page, browser, `sign-in-${browserName}`, () => page.evaluate(() => (window as any).again()), [0, 100, 200, 300, 450, 700], `Sign in, today (${browserName})`);
});

test('less motion', async ({ her: { page, client }, browserName }) => {
  await cakes(client, 8);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await card(page).waitFor(); await page.waitForTimeout(400);
  const names = (r: any) => Object.keys(r.anims);
  note(browserName, 'less motion: open a cake', names(await measure(page, browserName, 'raw r1', () => card(page).tap(), 500)));
  note(browserName, 'less motion: panel', names(await measure(page, browserName, 'raw r2', () => page.getByRole('button', { name: 'More actions' }).tap(), 500)));
});

test('tap targets', async ({ her: { page, client }, browserName }) => {
  test.skip(browserName !== 'chromium');
  await cakes(client, 8);
  const audit = async (where: string) => {
    const small = await page.evaluate(() => {
      const top = document.querySelector('dialog[open]') ?? document;
      return [...top.querySelectorAll('button:not(:disabled), a[href], [role=switch], select, input')].flatMap((e) => {
        e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect(); if (!r.width) return [];
        const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
        const mine = (x: number, y: number) => { const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e) && t.closest('label') !== null); };
        if (!mine(cx, cy)) return [];
        const reach = (dx: number, dy: number) => { let n = 0; while (n < 80 && mine(cx + dx * (n + 1), cy + dy * (n + 1))) n += 1; return n; };
        const w = reach(1, 0) + reach(-1, 0) + 1; const h = reach(0, 1) + reach(0, -1) + 1;
        return w < 44 || h < 44 ? [`${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)} ${w}x${h} SMALL`] : h < 48 || w < 48 ? [`${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)} ${w}x${h}`] : [];
      });
    });
    note('chromium', `targets ${where}`, small);
  };
  for (const [where, path] of [['list', '/'], ['pantry', '/pantry'], ['menu', '/menu'], ['settings', '/settings']] as const) { await page.goto(path); await page.locator('h1').waitFor(); await page.waitForTimeout(700); await audit(where); }
  await page.goto('/'); await card(page).tap(); await page.waitForTimeout(700); await audit('cake');
  await page.getByRole('link', { name: 'Edit recipe' }).tap(); await page.waitForTimeout(700); await audit('editor');
  await page.goto('/pantry'); await page.getByRole('button', { name: 'Add ingredient' }).tap(); await page.waitForTimeout(600); await audit('ingredient form');
});

test('waiting for a movement', async ({ her: { page, client }, browserName }) => {
  await cakes(client, 8);
  await page.goto('/');
  await card(page).tap(); await page.waitForTimeout(600);
  // Two quick taps on Back and a card: does the second count once the first is over?
  await page.getByRole('button', { name: 'More actions' }).tap(); await page.waitForTimeout(400);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap();
  await page.getByRole('link', { name: 'Edit recipe' }).tap();
  await page.waitForTimeout(500);
  note(browserName, 'closing a panel, then at once Edit recipe', await page.evaluate(() => location.pathname.endsWith('/edit')));
  const amount = page.locator('[data-row] button').first();
  await amount.tap(); await page.waitForTimeout(200);
  note(browserName, 'the slim bar', Object.entries((await measure(page, browserName, 'raw bar', async () => { await page.evaluate(() => { (document.activeElement as HTMLElement).blur(); window.scrollTo(0, 300); }); }, 500)).anims));
  expect(true).toBe(true);
});
