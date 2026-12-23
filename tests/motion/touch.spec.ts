// Real touches through the browser's own protocol: Chromium only.
import { cakes, expect, measure, note, OUT, sheet, strip, test } from './lab';
const card = (page: any, name = 'Basque cheesecake') => page.getByRole('main').getByRole('link').filter({ hasText: name });
test.skip(({ browserName }) => browserName !== 'chromium');
const brief = (r: any) => ({ frames: r.frames, worst: r.worst, over20: r.over20, anims: r.anims, first: r.rects.slice(0, 4), last: r.rects.slice(-3), steps: r.rects.length });
async function finger(page: any) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  return { cdp, down: (x: number, y: number) => send('touchStart', x, y), move: (x: number, y: number) => send('touchMove', x, y), up: () => send('touchEnd') };
}
const look = (page: any, name: string) => page.evaluate((text: string) => {
  const main = [...document.querySelectorAll('main li a, main li button')].find((e) => e.textContent!.includes(text))!;
  const card = main.parentElement!;
  const s = getComputedStyle(card);
  return `${main.matches(':active') ? 'pressed' : 'not pressed'} ${s.backgroundColor} ${s.transform}`;
}, name);

test('press', async ({ her: { page, client } }) => {
  await cakes(client, 20);
  await page.goto('/');
  await card(page).waitFor();
  await page.waitForTimeout(500);
  const f = await finger(page);
  const box = (await card(page, 'Lemon cake').first().boundingBox())!;
  const x = box.x + 180; const y = box.y + 40;
  // How soon, and what.
  await page.evaluate(() => { const w = window as any; w.press = []; let t0 = 0; window.addEventListener('pointerdown', () => { t0 = performance.now(); w.press.push('down'); }, true); window.addEventListener('pointercancel', () => w.press.push(`cancel ${Math.round(performance.now() - t0)}`), true); let was = ''; const go = () => { const a = document.querySelector('main a:active'); const s = a ? getComputedStyle(a.parentElement!).transform : 'none'; if (s !== was && t0) { w.press.push(`${s} at ${Math.round(performance.now() - t0)}, scrolled ${Math.round(scrollY)}`); was = s; } requestAnimationFrame(go); }; go(); });
  await f.down(x, y); await page.waitForTimeout(300);
  note('chromium', 'finger rests on a card', { now: await look(page, 'Lemon cake'), log: await page.evaluate(() => (window as any).press) });
  await page.evaluate(() => { (window as any).press = []; });
  for (let i = 1; i <= 12; i += 1) { await f.move(x, y - i * 12); await page.waitForTimeout(16); }
  note('chromium', 'then it scrolls away', { now: await look(page, 'Lemon cake'), log: await page.evaluate(() => (window as any).press) });
  await f.up(); await page.waitForTimeout(500);
  await page.evaluate(() => { window.scrollTo(0, 0); (window as any).press = []; });
  await page.waitForTimeout(200);
  await f.down(x, y);
  for (let i = 1; i <= 12; i += 1) { await page.waitForTimeout(12); await f.move(x, y - i * 14); }
  note('chromium', 'scrolling at once (a quick scroll over the list)', await page.evaluate(() => (window as any).press));
  await f.up();
  await page.waitForTimeout(600);
  // A long press.
  await page.evaluate(() => { window.scrollTo(0, 0); (window as any).menu = 0; window.addEventListener('contextmenu', () => { (window as any).menu += 1; }, true); });
  await page.waitForTimeout(200);
  await f.down(x, y); await page.waitForTimeout(900);
  note('chromium', 'a long press on a card', await page.evaluate(() => ({ contextmenu: (window as any).menu, selected: String(getSelection()), callout: getComputedStyle(document.querySelector('main a')!).userSelect })));
  await f.up();
});

test('switch by finger, tabs, search, long lists', async ({ her: { page, client }, browser }) => {
  await cakes(client, 40);
  await page.goto('/menu');
  await page.getByRole('switch').first().waitFor();
  await page.waitForTimeout(500);
  const f = await finger(page);
  const s = (await page.getByRole('switch').nth(3).boundingBox())!;
  await page.evaluate(() => { (window as any).log = []; for (const n of ['pointercancel', 'click', 'pointerup']) window.addEventListener(n, () => (window as any).log.push(n), true); });
  const before = await page.getByRole('switch').nth(3).getAttribute('aria-checked');
  await f.down(s.x + 18, s.y + 36);
  for (let i = 1; i <= 8; i += 1) { await f.move(s.x + 18 + i * 4, s.y + 36); await page.waitForTimeout(16); }
  await f.up(); await page.waitForTimeout(300);
  note('chromium', 'a switch dragged with a finger', { before, after: await page.getByRole('switch').nth(3).getAttribute('aria-checked'), log: await page.evaluate(() => (window as any).log) });
  const tab = (name: string) => page.getByRole('navigation').getByRole('link', { name });
  await page.evaluate(() => window.scrollTo(0, 2500)); await page.waitForTimeout(200);
  const t = await page.evaluate(() => { (window as any).ys = []; const b = performance.now(); let was = -1; const go = () => { if (scrollY !== was) (window as any).ys.push([Math.round(performance.now() - b), Math.round(scrollY)]); was = scrollY; if (performance.now() - b < 1500) requestAnimationFrame(go); }; go(); return 0; });
  await tab('Menu').tap(); await page.waitForTimeout(1500);
  const ys = await page.evaluate(() => (window as any).ys);
  note('chromium', 'the tab she is on, from 2500 px', { t, first: ys.slice(0, 3), last: ys.at(-1) });
  await tab('Cakes').tap(); await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 1500)); await page.waitForTimeout(200);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(100);
  const find = page.getByRole('searchbox', { name: 'Find a cake' });
  await find.tap();
  note('chromium', 'search: a letter', brief(await measure(page, 'chromium', 'raw search', () => page.keyboard.type('le'), 400, 'main li')));
  await page.getByRole('button', { name: /Clear/ }).tap().catch(() => {});
  note('chromium', 'search cleared', { left: await page.locator('main li').count(), value: await find.inputValue(), focus: await page.evaluate(() => document.activeElement?.tagName) });
  void browser;
});

test('slow processor', async ({ her: { page, client } }) => {
  await cakes(client, 40);
  await page.goto('/');
  await card(page).waitFor();
  await page.waitForTimeout(500);
  const { cdp } = await finger(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const go = async (what: string, act: () => Promise<unknown>, ms = 1200) => {
    await page.evaluate(() => { const w = window as any; w.t0 = 0; w.t1 = 0; window.addEventListener('click', () => { w.t0 = performance.now(); const l = () => (document.getAnimations().length ? (w.t1 = performance.now()) : requestAnimationFrame(l)); l(); }, { capture: true, once: true }); });
    const r = await measure(page, 'chromium', `raw slow ${what}`, act, ms);
    // Only the frames while something moves.
    note('chromium', `6x slower: ${what}`, { frames: r.frames, median: r.median, p95: r.p95, worst: r.worst, over20: r.over20, startsAfter: await page.evaluate(() => { const w = window as any; return w.t1 ? Math.round(w.t1 - w.t0) : null; }) });
  };
  await go('open a cake', () => card(page).tap());
  await go('open a panel', () => page.getByRole('button', { name: 'More actions' }).tap());
  await go('close it', () => page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap());
  await go('back to 41 cakes', () => page.getByRole('button', { name: 'Back', exact: true }).tap());
  await go('to the menu', () => page.getByRole('navigation').getByRole('link', { name: 'Menu' }).tap());
  await go('a switch', () => page.getByRole('switch').nth(2).tap());
  await go('to the pantry', () => page.getByRole('navigation').getByRole('link', { name: 'Pantry' }).tap());
  await go('open the ingredient form', () => page.getByRole('button', { name: 'Add ingredient' }).tap());
});

test('typing, segments, costs', async ({ her: { page, client }, browser }) => {
  await cakes(client, 8);
  await page.goto('/');
  await card(page).tap();
  await page.waitForTimeout(600);
  const field = page.getByLabel('What will you charge?');
  await field.tap();
  await page.evaluate(() => { const w = window as any; w.seen = []; let was = ''; const b = performance.now(); const go = () => { const t = [...document.querySelectorAll('[data-text]')].map((e) => (e as HTMLElement).dataset.text).join(' | '); if (t !== was) { w.seen.push(`${Math.round(performance.now() - b)}: ${t}`); was = t; } requestAnimationFrame(go); }; go(); });
  await page.keyboard.type('72,50', { delay: 90 });
  await page.waitForTimeout(500);
  const seen = await page.evaluate(() => (window as any).seen);
  note('chromium', 'You keep while she types 72,50 quickly', { steps: seen.length, seen: seen.slice(0, 40) });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  await page.getByRole('link', { name: 'Edit recipe' }).tap();
  await page.waitForTimeout(600);
  const type = page.getByRole('group', { name: 'Type' });
  await strip(page, browser, 'segments', () => type.getByRole('button', { name: 'Dessert' }).tap(), [0, 40, 80, 120], 'Cheesecake to Dessert, today', { x: 0, y: 160, width: 390, height: 160 });
  note('chromium', 'segments', brief(await measure(page, 'chromium', 'raw segments', () => type.getByRole('button', { name: 'Cake', exact: true }).tap(), 400)));
  const rowOpen = page.locator('[data-row] button').first();
  note('chromium', 'a recipe row opens', brief(await measure(page, 'chromium', 'raw row', () => rowOpen.tap(), 500, '[data-row]')));
  await page.keyboard.press('Escape'); await page.locator('h1').tap(); await page.waitForTimeout(400);
  const costs = page.getByRole('button', { name: /Costs for this cake/ });
  await costs.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  note('chromium', 'the costs unfold', brief(await measure(page, 'chromium', 'raw costs', () => costs.tap(), 500, '#cake-costs')));
  expect(OUT).toBeTruthy(); void sheet;
});
