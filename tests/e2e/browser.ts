// A browser of its own, with its data in a folder, that can be killed like an app on
// a phone: no page hears about it, and nothing more is written.
import { spawn } from 'node:child_process';
import { chromium, type BrowserContext, type Page } from '@playwright/test';

export async function ownBrowser(folder: string): Promise<{ context: BrowserContext; kill(): Promise<void> }> {
  // Playwright knows which browser it has installed; this only asks for its path.
  const server = await chromium.launchServer();
  const path = server.process().spawnfile;
  await server.close();

  const browser = spawn(path, [
    '--headless', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--remote-debugging-port=0', `--user-data-dir=${folder}`, 'about:blank',
  ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  const ended = new Promise<void>((resolve) => { browser.once('exit', () => resolve()); });
  const address = await new Promise<string>((resolve, reject) => {
    let said = '';
    browser.stderr.on('data', (text) => {
      said += text;
      const found = /DevTools listening on (ws:\S+)/.exec(said);
      if (found) resolve(found[1]!);
    });
    browser.once('error', reject);
    browser.once('exit', () => reject(new Error(`The browser didn’t start: ${said}`)));
  });
  const connected = await chromium.connectOverCDP(address);
  return {
    context: connected.contexts()[0]!,
    async kill() {
      // Its whole group: the browser and every process it started.
      process.kill(-browser.pid!, 'SIGKILL');
      await ended;
    },
  };
}

/** Starts a browser of its own, signed in as she is on `page`. Again on the same folder: she opens Fofa once more. */
export async function killable(page: Page, folder: string): Promise<() => Promise<{ page: Page; kill(): Promise<void> }>> {
  const session = await page.evaluate(() => Object.entries(localStorage).find(([key]) => key.endsWith('-auth-token'))!);
  return async () => {
    const browser = await ownBrowser(folder);
    const own = await browser.context.newPage();
    await own.addInitScript(([key, value]) => localStorage.setItem(key, value), session);
    return { page: own, kill: browser.kill };
  };
}

/** What IndexedDB holds by now, as one text. localStorage may not be on the disk yet. */
export const inDatabase = (page: Page, name: string, table: string) => page.evaluate(({ name, table }) =>
  new Promise<string>((resolve) => {
    const open = indexedDB.open(name);
    open.onsuccess = () => {
      const rows = open.result.transaction(table).objectStore(table).getAll();
      rows.onsuccess = () => { open.result.close(); resolve(JSON.stringify(rows.result)); };
    };
  }), { name, table });
