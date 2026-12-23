import type { Browser, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { seed, test, expect } from '../e2e/session';
export { test, expect, seed };
export const OUT = '/private/tmp/claude-501/s/058490479907/scratchpad/motion-out';
mkdirSync(OUT, { recursive: true });

const NAMES: [string, string][] = [['Carrot cake', 'cake'], ['Lemon cake', 'cake'], ['Tiramisu', 'dessert'], ['Strawberry cake', 'cake'],
  ['Brownie', 'dessert'], ['Raspberry cake', 'cake'], ['Pistachio cheesecake', 'cheesecake'], ['Apple cake', 'cake']];
export async function cakes(client: SupabaseClient, count: number) {
  await seed(client, 'sample');
  const { error } = await client.from('cakes').insert(Array.from({ length: count }, (_, i) => ({
    name: i < 8 ? NAMES[i]![0] : `${NAMES[i % 8]![0]} ${i}`, type: NAMES[i % 8]![1],
    box: 1.5, energy: 0.8, delivery: 0, labour_hours: 1 + (i % 7) / 2, markup: 60, position: i + 10,
  })));
  if (error) throw error;
}

/** Runs in the page: notes every animation and every frame. */
export async function watch(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    const lab: any = (w.lab = { on: true, frames: [], anims: new Map(), start: performance.now(), marks: [], rects: [] });
    const name = (a: any) => {
      const e = a.effect; const t = e?.target as Element | null;
      const label = t ? `${t.tagName.toLowerCase()}${t.getAttribute('data-panel') !== null ? '[panel]' : ''}.${(t.getAttribute('class') ?? '').split(' ')[0]}` : '';
      return `${e?.pseudoElement ?? label} ${a.animationName ?? a.transitionProperty ?? 'script'}`;
    };
    const look = (now: number) => {
      if (!lab.on) return;
      lab.frames.push(now);
      for (const a of document.getAnimations() as any[]) {
        const key = name(a);
        const t = a.effect.getTiming();
        const old = lab.anims.get(key);
        if (!old) lab.anims.set(key, { from: Math.round(now - lab.start), to: Math.round(now - lab.start), duration: t.duration, delay: t.delay, easing: t.easing !== 'linear' ? t.easing : (a.effect.getKeyframes?.()[0]?.easing ?? t.easing) });
        else old.to = Math.round(now - lab.start);
      }
      const watched = lab.selector ? [...document.querySelectorAll(lab.selector)] : [];
      if (lab.selector) lab.rects.push([Math.round(now - lab.start), ...watched.slice(0, 6).map((e: Element) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height), Number(getComputedStyle(e).opacity)]; })]);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}
export async function follow(page: Page, selector: string) { await page.evaluate((s) => { (window as any).lab.selector = s; }, selector); }
export async function result(page: Page) {
  return page.evaluate(() => {
    const lab = (window as any).lab; lab.on = false;
    const gaps = lab.frames.slice(1).map((t: number, i: number) => t - lab.frames[i]).sort((a: number, b: number) => a - b);
    const at = (p: number) => Math.round((gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] ?? 0) * 10) / 10;
    return { frames: gaps.length, median: at(0.5), p95: at(0.95), worst: at(1), over20: gaps.filter((g: number) => g > 20).length, anims: Object.fromEntries(lab.anims), rects: lab.rects };
  });
}
export function note(browser: string, what: string, data: unknown) { appendFileSync(`${OUT}/log-${browser}.jsonl`, `${JSON.stringify({ what, data })}\n`); }

/** Does `act`, notes what moves for `ms`. */
export async function measure(page: Page, browser: string, what: string, act: () => Promise<unknown>, ms = 900, selector?: string) {
  await watch(page);
  if (selector) await follow(page, selector);
  await act();
  await page.waitForTimeout(ms);
  const found = await result(page);
  if (selector) found.rects = found.rects.filter((r: any, i: number, all: any[]) => i === 0 || JSON.stringify(r.slice(1)) !== JSON.stringify(all[i - 1].slice(1)));
  note(browser, what, found);
  return found;
}

/** Holds everything that `act` starts at each of `times`, and takes a picture of it. */
export async function strip(page: Page, browser: Browser, file: string, act: () => Promise<unknown>, times: number[], title = '', clip?: { x: number; y: number; width: number; height: number }) {
  await page.evaluate(() => {
    const w = window as any;
    w.held = new Set();
    w.holding = true;
    const hold = () => {
      if (!w.holding) return;
      for (const a of document.getAnimations()) if (!w.held.has(a) && a.playState !== 'finished') { a.pause(); a.currentTime = 0; w.held.add(a); }
      requestAnimationFrame(hold);
    };
    hold();
  });
  const shots: { t: number | string; png: Buffer }[] = [{ t: 'before', png: await page.screenshot({ clip, scale: 'css' }) }];
  await act();
  await page.waitForTimeout(350);
  for (const t of times) {
    await page.evaluate(async (at) => {
      for (const a of (window as any).held) { try { a.currentTime = at; } catch { /* gone */ } }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, t);
    shots.push({ t, png: await page.screenshot({ clip, scale: 'css', timeout: 8000 }) });
  }
  await page.evaluate(() => { const w = window as any; w.holding = false; for (const a of w.held) { try { a.finish(); } catch { /* gone */ } } });
  await page.waitForTimeout(100);
  shots.push({ t: 'after', png: await page.screenshot({ clip, scale: 'css' }) });
  await sheet(browser, file, shots, title);
}
/** Real time: pictures one after the other, each with the time it was taken. */
export async function live(page: Page, browser: Browser, file: string, act: () => Promise<unknown>, count: number, title = '') {
  const shots: { t: number | string; png: Buffer }[] = [{ t: 'before', png: await page.screenshot({ scale: 'css' }) }];
  await act();
  const began = Date.now();
  for (let i = 0; i < count; i += 1) { const t = Date.now() - began; shots.push({ t: `~${t}`, png: await page.screenshot({ scale: 'css' }) }); }
  await sheet(browser, file, shots, title);
}
export async function sheet(browser: Browser, file: string, shots: { t: number | string; png: Buffer }[], title: string) {
  const context = await browser.newContext({ viewport: { width: Math.min(shots.length * 206 + 12, 2200), height: 520 } });
  const page = await context.newPage();
  await page.setContent(`<body style="margin:0;padding:6px;background:#fff;font:14px system-ui"><b>${title}</b><div style="display:flex;gap:6px;margin-top:4px">${shots.map(({ t, png }) => `<div style="width:200px"><img style="width:200px;border:1px solid #bbb;display:block" src="data:image/png;base64,${png.toString('base64')}">${typeof t === 'number' ? `${t} ms` : t}</div>`).join('')}</div>`);
  writeFileSync(`${OUT}/${file}.png`, await page.screenshot({ fullPage: true }));
  await context.close();
}
