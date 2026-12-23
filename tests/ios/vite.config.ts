// To look at Fofa on a real iPhone or its simulator: the app as it is, signed in with a new account full of
// examples, with a box that shows what Safari says about the keyboard. It has its own config, so nothing
// of it can get into what is delivered. Local Supabase only. One rule: the simulator's own keyboard has to
// be on the screen, and letters are tapped there, or Safari behaves as with a real keyboard.
//
//   npx vite --config tests/ios/vite.config.ts
//   http://localhost:5800/enter?to=/pantry     signs in, and opens a page. With &hud=0 without the box:
//                                              being fixed itself, it can change the colours at the edges
//   http://localhost:5800/home?to=/pantry      the same, to be put on the home screen
//   http://localhost:5800/out                  signs out: the sign-in page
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

const iphone: Plugin = {
  name: 'iphone',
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
      } else if (url.pathname === '/home.webmanifest') {
        // As the app's own: otherwise iOS takes every other address for another site, and shows its bars.
        response.setHeader('content-type', 'application/manifest+json');
        response.end(JSON.stringify({ name: 'Fofa', short_name: 'Fofa', start_url: `/home${url.search}`, scope: '/', display: 'standalone', background_color: '#ffe6ec', theme_color: '#ffe6ec' }));
      } else if (url.pathname === '/out') {
        html('<!doctype html><script>localStorage.clear(); location.replace("/");</script>');
      } else if (url.pathname === '/enter' || url.pathname === '/home') {
        html(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Fofa test</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<link rel="manifest" href="/home.webmanifest${url.search.replaceAll('&', '&amp;')}"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Fofa test"><meta name="apple-mobile-web-app-status-bar-style" content="default">
<body style="font:20px system-ui;padding:80px 20px"><p>One moment…</p><script>
const asked = new URLSearchParams(location.search);
if (location.pathname === '/home' && !navigator.standalone) document.querySelector('p').textContent = 'Put this page on the home screen, and open it from there.';
else fetch('/session').then((answer) => answer.json()).then((stored) => {
  localStorage.clear();
  for (const [key, value] of stored) localStorage.setItem(key, value);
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
  { root: here('../..'), cacheDir: here('../../node_modules/.vite-ios'), plugins: [iphone], server: { port: 5800, strictPort: true } },
));
