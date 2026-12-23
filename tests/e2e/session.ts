import { test as base, expect, type Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseLegacy } from '../../src/import/legacy';
import { moveToAccount } from '../../src/import/move';
import { SAMPLE } from '../../src/import/sample';
import { createAccount, localApi } from '../helpers/accounts';

export interface Her {
  page: Page;
  client: SupabaseClient;
  account: { id: string; email: string };
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const isElsewhere = (url: URL) =>
  ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) && !LOCAL_HOSTS.includes(url.hostname)
  // Each a site of its own on this computer (server.ts).
  && !url.hostname.endsWith('.localhost');

export const test = base.extend<{ her: Her }>({
  // Every test: nothing may leave this computer.
  context: async ({ context }, use) => {
    const elsewhere: string[] = [];
    await context.route(isElsewhere, (route) => route.abort());
    context.on('request', (request) => {
      const url = new URL(request.url());
      if (isElsewhere(url)) elsewhere.push(url.host);
    });
    context.on('page', (page) => page.on('websocket', (socket) => {
      const url = new URL(socket.url());
      if (isElsewhere(url)) elsewhere.push(url.host);
    }));
    await use(context);
    expect(elsewhere, 'requests to other computers').toEqual([]);
  },

  // A new member, already signed in when the app loads.
  her: async ({ page }, use) => {
    const stored: [string, string][] = [];
    const { client, id, email } = await createAccount(localApi(), { member: true }, {
      auth: {
        autoRefreshToken: false,
        // supabase-js chooses the key and the shape; this only catches them.
        storage: {
          getItem: (key) => stored.find(([name]) => name === key)?.[1] ?? null,
          setItem: (key, value) => { stored.push([key, value]); },
          removeItem: () => {},
        },
      },
    });
    const session = stored.findLast(([key]) => key.endsWith('-auth-token'));
    if (!session) throw new Error('supabase-js stored no session');
    await page.addInitScript(([key, value]) => {
      // Once per tab, so that signing out stays signed out after a reload.
      if (sessionStorage.getItem('fofa-test-signed-in')) return;
      sessionStorage.setItem('fofa-test-signed-in', 'yes');
      localStorage.setItem(key, value);
    }, session);
    await use({ page, client, account: { id, email } });
  },
});

export { expect };

/** Her sign-in as supabase-js stores it, for a browser of its own. */
export async function sessionOf(page: Page, address: string): Promise<[string, string]> {
  await page.goto(address);
  return page.evaluate(() => Object.entries(localStorage).find(([key]) => key.endsWith('-auth-token'))!);
}

/** Whatever moves has come to its place, such as a panel that rises. Before that nothing can be measured, or tapped at a place. */
export const arrived = (page: Page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));

/**
 * The panels that have closed have given their steps in the history back. That takes a moment, and until
 * then a page that is loaded is cut off by it. For whoever loads one right after closing a panel.
 */
export const stepGone = (page: Page) => expect.poll(() => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0)).toBe(0);

/** Skips a test in Safari's engine, which has no such tool for tests: fingers that move, a slow processor, the clipboard. */
export function needsChromium(page: Page): void {
  test.skip(page.context().browser()!.browserType().name() !== 'chromium', 'needs a tool that only Chromium has');
}

/** Fills her account with the old app's example data. */
export async function seed(client: SupabaseClient, what: 'sample'): Promise<void> {
  if (what !== 'sample') throw new Error(`Unknown seed: ${what}`);
  const report = await moveToAccount(client, parseLegacy(JSON.stringify(SAMPLE)));
  if (report.problems.length > 0) throw new Error(report.problems.join(' '));
}
