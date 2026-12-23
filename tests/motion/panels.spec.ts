import { cakes, expect, live, measure, note, strip, test } from './lab';
const card = (page: any, name = 'Basque cheesecake') => page.getByRole('main').getByRole('link').filter({ hasText: name });
const brief = (r: any) => ({ frames: r.frames, worst: r.worst, over20: r.over20, anims: r.anims, first: r.rects.slice(0, 4), last: r.rects.slice(-3), steps: r.rects.length });

test('panels', async ({ her: { page, client }, browserName, browser }) => {
  await cakes(client, 8);
  await page.goto('/');
  await card(page).tap();
  await page.waitForTimeout(600);
  const more = page.getByRole('button', { name: 'More actions' });
  const close = page.getByRole('dialog').getByRole('button', { name: 'Close' });
  const see = async (what: string, act: () => Promise<unknown>) => note(browserName, what, brief(await measure(page, browserName, `raw ${what}`, act, 700, '[data-panel]')));
  await see('panel opens', () => more.tap());
  await see('panel closes by X', () => close.tap());
  await more.tap(); await page.waitForTimeout(400);
  await see('panel closes by a tap outside', () => page.touchscreen.tap(200, 200));
  await more.tap(); await page.waitForTimeout(400);
  await see('panel closes by back', () => page.goBack());
  await more.tap(); await page.waitForTimeout(400);
  await see('from one panel to the next (Scale)', () => page.getByRole('dialog').getByRole('button', { name: /Scale/ }).tap());
  await close.tap(); await page.waitForTimeout(400);
  await strip(page, browser, `panel-open-${browserName}`, () => more.tap(), [0, 40, 80, 120, 160, 200], `A panel opens, today (${browserName})`);
  await live(page, browser, `panel-close-${browserName}`, () => close.tap(), 3, `The same panel closes, today (${browserName}): real time`);
  // A tap on a row while it rises.
  await page.evaluate(() => { const go = () => { const a = document.getAnimations().find((x: any) => x.animationName?.includes('rise')); if (!a) { requestAnimationFrame(go); return; } a.pause(); a.currentTime = 120; }; go(); });
  await more.tap();
  await page.waitForTimeout(150);
  const at = (await close.boundingBox())!;
  await page.touchscreen.tap(at.x + 20, at.y + 20);
  await page.waitForTimeout(300);
  note(browserName, 'a tap on X while the panel rises closes it', await page.getByRole('dialog').count() === 0);
});

test('drag', async ({ her: { page, client }, browserName }) => {
  await cakes(client, 8);
  await page.goto('/');
  await card(page).tap();
  await page.waitForTimeout(600);
  const more = page.getByRole('button', { name: 'More actions' });
  const drag = async (from: { x: number; y: number }, distance: number, steps: number) => {
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    for (let i = 1; i <= steps; i += 1) { await page.mouse.move(from.x, from.y + (distance * i) / steps); await page.waitForTimeout(16); }
  };
  const panel = page.locator('[data-panel]');
  await more.tap(); await page.waitForTimeout(400);
  const box = (await panel.boundingBox())!;
  await drag({ x: 150, y: box.y + 30 }, box.height * 0.25, 12);
  note(browserName, 'held a quarter down', await page.evaluate(() => ({ top: Math.round(document.querySelector('[data-panel]')!.getBoundingClientRect().top), backdrop: getComputedStyle(document.querySelector('dialog[open]')!, '::backdrop').backgroundColor })));
  note(browserName, 'let go: springs back', brief(await measure(page, browserName, 'raw spring back', () => page.mouse.up(), 500, '[data-panel]')));
  // From the content, at its top.
  await drag({ x: 150, y: box.y + box.height - 60 }, 160, 10);
  note(browserName, 'dragged by its content', { moved: Math.round((await panel.boundingBox())!.y - box.y) });
  await page.mouse.up(); await page.waitForTimeout(300);
  if (await panel.count() === 0) { await more.tap(); await page.waitForTimeout(400); }
  await drag({ x: 150, y: box.y + 30 }, -80, 8);
  note(browserName, 'dragged up', { moved: Math.round((await panel.boundingBox())!.y - box.y) });
  await page.mouse.up(); await page.waitForTimeout(300);
  await drag({ x: 150, y: box.y + 30 }, box.height * 0.5, 12);
  note(browserName, 'let go past a third', brief(await measure(page, browserName, 'raw drag close', () => page.mouse.up(), 500, '[data-panel]')));
  await more.tap(); await page.waitForTimeout(400);
  await drag({ x: 150, y: box.y + 30 }, 60, 3);
  note(browserName, 'a flick of 60 px', brief(await measure(page, browserName, 'raw flick', () => page.mouse.up(), 500, '[data-panel]')));
  expect(true).toBe(true);
});

test('messages and lists', async ({ her: { page, client }, browserName, browser }) => {
  await cakes(client, 8);
  await page.goto('/');
  await card(page, 'Carrot cake').tap();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'More actions' }).tap();
  await page.waitForTimeout(400);
  note(browserName, 'delete a cake', brief(await measure(page, browserName, 'raw delete', () => page.getByRole('dialog').getByRole('button', { name: /^Delete/ }).tap(), 900, 'main li')));
  note(browserName, 'undo it', brief(await measure(page, browserName, 'raw undo', () => page.getByRole('button', { name: 'Undo' }).tap(), 700, 'main li')));
  await page.getByRole('navigation').getByRole('link', { name: 'Pantry' }).tap();
  await page.waitForTimeout(500);
  await page.getByRole('main').getByRole('button').nth(2).tap();
  await page.waitForTimeout(400);
  const remove = page.getByRole('dialog').getByRole('button', { name: /^Delete/ });
  await remove.scrollIntoViewIfNeeded();
  await remove.tap();
  await page.waitForTimeout(400);
  const sure = page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true });
  const act = async () => { if (await sure.count()) await sure.last().tap(); };
  note(browserName, 'delete an ingredient', brief(await measure(page, browserName, 'raw delete ingredient', act, 900, 'main li, [role=status] > div')));
  await live(page, browser, `undo-${browserName}`, () => page.getByRole('button', { name: 'Undo' }).tap(), 3, `Undo in the pantry, today (${browserName}): real time`);
  await page.getByRole('navigation').getByRole('link', { name: 'Menu' }).tap();
  await page.waitForTimeout(500);
  note(browserName, 'switch', brief(await measure(page, browserName, 'raw switch', () => page.getByRole('switch').nth(1).tap(), 500, 'main li')));
  await strip(page, browser, `switch-${browserName}`, () => page.getByRole('switch').nth(2).tap(), [0, 50, 100, 150], `A switch, today (${browserName})`, { x: 0, y: 150, width: 390, height: 260 });
  const knob = (await page.getByRole('switch').nth(3).boundingBox())!;
  await page.mouse.move(knob.x + 18, knob.y + 36); await page.mouse.down(); await page.mouse.move(knob.x + 45, knob.y + 36, { steps: 5 }); await page.mouse.up();
  note(browserName, 'a switch dragged across', await page.getByRole('switch').nth(3).getAttribute('aria-checked'));
  await page.getByRole('navigation').getByRole('link', { name: 'Cakes' }).tap();
  await page.waitForTimeout(500);
  note(browserName, 'filter', brief(await measure(page, browserName, 'raw filter', () => page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Desserts' }).tap(), 500, 'main li')));
});
