import { cakes, expect, measure, note, strip, test } from './lab';

const card = (page: any, name = 'Basque cheesecake') => page.getByRole('main').getByRole('link').filter({ hasText: name });
test('pages', async ({ her: { page, client }, browserName, browser }) => {
  await cakes(client, 8);
  await page.goto('/');
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(500);
  const T = [0, 50, 100, 150, 200, 250];
  await measure(page, browserName, 'open cake', () => card(page).tap());
  await measure(page, browserName, 'back button from cake', () => page.getByRole('button', { name: 'Back', exact: true }).tap());
  await measure(page, browserName, 'open cake again', () => card(page).tap());
  await measure(page, browserName, 'browser back from cake', () => page.goBack());
  await strip(page, browser, `open-cake-${browserName}`, () => card(page).tap(), T, `Open a cake, today (${browserName})`);
  await strip(page, browser, `back-cake-${browserName}`, () => page.goBack(), T, `Back to the list, today (${browserName})`);
  await card(page).tap();
  await page.waitForTimeout(500);
  await measure(page, browserName, 'open editor', () => page.getByRole('link', { name: 'Edit recipe' }).tap());
  await measure(page, browserName, 'cancel editor', () => page.getByRole('button', { name: 'Cancel', exact: true }).tap());
  await strip(page, browser, `open-editor-${browserName}`, () => page.getByRole('link', { name: 'Edit recipe' }).tap(), T, `Open the recipe, today (${browserName})`);
  await page.goBack();
  await page.waitForTimeout(400);
  await page.goBack();
  await page.waitForTimeout(400);
  await measure(page, browserName, 'open settings', () => page.getByRole('button', { name: 'Settings' }).tap());
  await measure(page, browserName, 'back from settings', () => page.getByRole('button', { name: 'Back', exact: true }).tap());
  await strip(page, browser, `open-settings-${browserName}`, () => page.getByRole('button', { name: 'Settings' }).tap(), T, `Open settings, today (${browserName})`);
  await page.goBack();
  await page.waitForTimeout(400);
  const tab = (name: string) => page.getByRole('navigation').getByRole('link', { name });
  await measure(page, browserName, 'tab to pantry', () => tab('Pantry').tap());
  await measure(page, browserName, 'tab to menu', () => tab('Menu').tap());
  await strip(page, browser, `tab-${browserName}`, () => tab('Cakes').tap(), [0, 40, 80, 120, 160, 200], `Menu to Cakes, today (${browserName})`);
  expect(true).toBe(true);
  note(browserName, 'done pages', {});
});

test('taps during movement', async ({ her: { page, client }, browserName }) => {
  await cakes(client, 8);
  await page.goto('/');
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(500);
  await page.evaluate(() => { (window as any).taps = []; window.addEventListener('click', (e) => (window as any).taps.push([Math.round(performance.now()), (e.target as Element).closest('a,button')?.getAttribute('aria-label') ?? (e.target as Element).closest('a,button')?.textContent?.slice(0, 30) ?? (e.target as Element).tagName]), true); });
  const box = (await card(page, 'Carrot cake').boundingBox())!;
  const other = (await card(page, 'Brownie').boundingBox())!;
  // Holds the movement at 80 ms, so that the tap is certainly inside it.
  const hold = () => page.evaluate(() => new Promise<number>((done) => {
    const look = () => { const all = document.getAnimations(); if (all.length === 0) { requestAnimationFrame(look); return; } all.forEach((a) => { a.pause(); a.currentTime = 80; }); done(all.length); };
    look();
  }));
  await page.touchscreen.tap(box.x + 150, box.y + 40);
  note(browserName, 'held open', await hold());
  await page.touchscreen.tap(34, 32); // The back button of the page that is coming.
  await page.waitForTimeout(700);
  note(browserName, 'tap Back while the cake opens', { path: await page.evaluate(() => location.pathname.slice(0, 8)), taps: await page.evaluate(() => (window as any).taps), running: await page.evaluate(() => document.getAnimations().length) });
  await page.goto('/');
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(400);
  await card(page, 'Carrot cake').tap();
  await page.waitForTimeout(600);
  await page.evaluate(() => { (window as any).taps = []; window.addEventListener('click', (e) => (window as any).taps.push((e.target as Element).closest('a,button')?.textContent?.slice(0, 30) ?? (e.target as Element).tagName), true); });
  await page.touchscreen.tap(34, 32);
  await hold();
  await page.touchscreen.tap(other.x + 150, other.y + 40);
  await page.waitForTimeout(700);
  note(browserName, 'tap another cake while going back', { path: await page.evaluate(() => location.pathname.slice(0, 8)), h1: await page.locator('h1').textContent(), taps: await page.evaluate(() => (window as any).taps) });
});
