import { defineConfig, devices } from '@playwright/test';

/**
 * The drawing tests load the TypeScript modules straight into a page, so they need
 * Vite's dev server rather than the built app. No Supabase, nothing outside this computer.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: 'artwork.spec.ts',
  outputDir: 'node_modules/.cache/artwork-results',
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5176' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5176 --strictPort',
    url: 'http://127.0.0.1:5176',
    reuseExistingServer: false,
  },
});
