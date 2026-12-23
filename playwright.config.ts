import { defineConfig } from '@playwright/test';
import { localApi } from './tests/helpers/accounts';

// Stops here unless a local Supabase answers, so these tests can't touch the hosted one.
const api = localApi();
// Another copy of the project can run its tests at the same time, on another port.
const port = Number(process.env.E2E_PORT ?? 5174);
const origin = `http://localhost:${port}`;
const parts = `http://localhost:${port + 1}`;
// The test page with the save hooks (tests/e2e/harness), served on a port of its own.
const harness = port + 10;
// Kept out of dist/, so a build that points at this computer is never deployed by mistake.
// One folder per port, so that two runs side by side don't overwrite each other's.
const out = `node_modules/.fofa-e2e-${port}`;

// E2E_ENGINE=webkit runs every test of the phone in Safari's engine.
const engine = process.env.E2E_ENGINE === 'webkit' ? { browserName: 'webkit' as const } : {};

export default defineConfig({
  testDir: 'tests/e2e',
  // Every test makes its own account, so they can run side by side.
  fullyParallel: true,
  workers: 4,
  // No service worker may answer in place of the server or the test.
  use: { baseURL: origin, serviceWorkers: 'block' },
  projects: [
    { name: 'phone', testIgnore: ['artwork.spec.ts', 'wide.spec.ts'], use: { ...engine, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'small', testIgnore: ['artwork.spec.ts', 'wide.spec.ts', 'parts.spec.ts', 'feel.spec.ts', 'motion.spec.ts'], use: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } },
    // Safari's engine, for the parts where the two differ. It has no keyboard on the screen, and not the
    // iPhone's own date fields: safari.spec.ts imitates those.
    { name: 'iphone', testMatch: ['install.spec.ts', 'rescue.spec.ts', 'safari.spec.ts', 'iphone.spec.ts', 'motion.spec.ts', 'parts.spec.ts', 'ingredient-form.spec.ts', 'edit-cake.spec.ts'], use: { browserName: 'webkit', viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true } },
    { name: 'computer', testIgnore: ['artwork.spec.ts', 'parts.spec.ts', 'feel.spec.ts', 'motion.spec.ts'], use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [
    {
      // Served as Vercel does it, with later releases for the tests about updates.
      command: [
        `npx vite build --outDir ${out}`,
        ...['next', 'third', 'throws', 'waits', 'hangs']
          .map((name) => `FOFA_RELEASE=${name} npx vite build --config tests/e2e/next.config.ts --outDir ${out}-${name}`),
        `FOFA_RELEASE=moved VITE_MOVED_TO='http://localhost:${port}/?new' npx vite build --config tests/e2e/next.config.ts --outDir ${out}-moved`,
        `node --experimental-strip-types tests/e2e/server.ts ${port} ${out}`,
      ].join(' && '),
      url: origin,
      reuseExistingServer: false,
      env: { VITE_SUPABASE_URL: api.url, VITE_SUPABASE_PUBLISHABLE_KEY: api.publicKey },
    },
    // The shared parts on a page of their own. Never built, so never deployed.
    {
      command: 'npx vite tests/parts --config vite.config.ts --port ' + (port + 1) + ' --strictPort',
      url: parts,
      reuseExistingServer: false,
    },
    {
      command: `npx vite --config tests/e2e/harness/vite.config.ts --port ${harness} --strictPort`,
      url: `http://localhost:${harness}`,
      reuseExistingServer: false,
      env: { VITE_SUPABASE_URL: api.url, VITE_SUPABASE_PUBLISHABLE_KEY: api.publicKey },
    },
  ],
});
