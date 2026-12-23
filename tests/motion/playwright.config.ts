// Lab only: the servers are started by hand on 5520, 5521 and 5530, so that one test starts at once.
import { defineConfig } from '@playwright/test';
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const projects = [
  { name: 'iphone', use: { browserName: 'webkit' as const, ...phone, viewport: { width: 440, height: 956 } } },
  { name: 'chromium', use: { browserName: 'chromium' as const, ...phone } },
  { name: 'webkit', use: { browserName: 'webkit' as const, ...phone } },
];
export default defineConfig({
  testDir: process.env.LAB_DIR ?? '.', fullyParallel: true, workers: 3, timeout: 55_000, reporter: 'list', outputDir: '../../node_modules/.motion-results',
  use: { baseURL: `http://localhost:${process.env.E2E_PORT ?? 5520}`, serviceWorkers: 'block' },
  projects,
});
