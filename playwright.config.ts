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

export default defineConfig({
  testDir: 'tests/e2e',
  // Every test makes its own account, so they can run side by side.
  fullyParallel: true,
  workers: 4,
  // No service worker may answer in place of the server or the test.
  use: { baseURL: origin, serviceWorkers: 'block' },
  projects: [
    { name: 'phone', testIgnore: ['artwork.spec.ts'], use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    // The owner's iPhone. Only what is about movement: the rest doesn't depend on the engine.
    { name: 'webkit', testMatch: ['motion.spec.ts'], use: { browserName: 'webkit', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'small', testIgnore: ['artwork.spec.ts', 'parts.spec.ts', 'feel.spec.ts', 'motion.spec.ts'], use: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } },
    { name: 'computer', testIgnore: ['artwork.spec.ts', 'parts.spec.ts', 'feel.spec.ts', 'motion.spec.ts'], use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [
    {
      command: `npx vite build --outDir ${out} && npx vite preview --outDir ${out} --port ${port} --strictPort`,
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
