// To look at the panels on a real iPhone or its simulator: the app as it is, signed in with a new account
// full of examples, and with what happens under the keyboard exchanged by the address (seen.ts here).
// It has its own config, so nothing of it can get into what is delivered. Local Supabase only.
//
//   npx vite --config tests/ios/vite.config.ts
//   http://localhost:5800/enter?panel=a&to=/pantry    signs in, and opens a page
//   http://localhost:5800/home?panel=a                the same, to be put on the home screen
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import app from '../../vite.config';
import { parseLegacy } from '../../src/import/legacy';
import { moveToAccount } from '../../src/import/move';
import { SAMPLE } from '../../src/import/sample';
import { createAccount, localApi } from '../helpers/accounts';

const api = localApi();
process.env.VITE_SUPABASE_URL = api.url;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = api.publicKey;
const here = (name: string) => fileURLToPath(new URL(name, import.meta.url));
/** Every number the phone has reported, one line each. */
const NUMBERS = here('../../node_modules/.numbers.log');

async function signIn(): Promise<[string, string][]> {
  const stored = new Map<string, string>();
  const { client } = await createAccount(api, { member: true }, {
    auth: {
      autoRefreshToken: false,
      storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => { stored.set(key, value); }, removeItem: () => {} },
    },
  });
  await moveToAccount(client, parseLegacy(JSON.stringify(SAMPLE)));
  return [...stored].filter(([key]) => key.endsWith('-auth-token'));
}

const panels: Plugin = {
  name: 'panels',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source === './seen' && importer?.includes('/src/ui/')) return here('./seen.ts');
  },
  transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'module', src: '/tests/ios/numbers.ts' }, injectTo: 'head-prepend' }],
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const html = (text: string) => {
        response.setHeader('content-type', 'text/html; charset=utf-8');
        response.end(text);
      };
      if (url.pathname === '/numbers') {
        let text = '';
        request.on('data', (part) => { text += String(part); });
        request.on('end', () => {
          appendFileSync(NUMBERS, `${text}\n`);
          response.statusCode = 204;
          response.end();
        });
      } else if (url.pathname === '/session') {
        signIn().then((stored) => {
          response.setHeader('content-type', 'application/json');
          response.end(JSON.stringify(stored));
        }, next);
      } else if (url.pathname === '/enter' || url.pathname === '/home') {
        html(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Fofa test</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Fofa test"><meta name="apple-mobile-web-app-status-bar-style" content="default">
<body style="font:20px system-ui;padding:80px 20px"><p>One moment…</p><script>
const asked = new URLSearchParams(location.search);
if (location.pathname === '/home' && !navigator.standalone) document.querySelector('p').textContent = 'Put this page on the home screen, and open it from there.';
else fetch('/session').then((answer) => answer.json()).then((stored) => {
  localStorage.clear();
  for (const [key, value] of stored) localStorage.setItem(key, value);
  localStorage.setItem('panel', asked.get('panel') || 'now');
  localStorage.setItem('hud', asked.get('hud') || '1');
  location.replace(asked.get('to') || '/pantry');
});
</script></body></html>`);
      } else next();
    });
  },
};

export default defineConfig((env) => mergeConfig(
  typeof app === 'function' ? (app as (env: unknown) => object)(env) : app,
  { root: here('../..'), cacheDir: here('../../node_modules/.vite-ios'), plugins: [panels], server: { port: 5800, strictPort: true } },
));
