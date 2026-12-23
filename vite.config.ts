import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/** Where this build goes. */
let out = 'dist';

export default defineConfig({
  // For the last line in Settings.
  define: { 'import.meta.env.VITE_BUILT': JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    { name: 'where', configResolved: ({ root, build }) => { out = resolve(root, build.outDir); } },
    {
      name: 'oldest',
      apply: 'build',
      configResolved({ root, publicDir }) {
        const version = Number(/VERSION = (\d+)/.exec(readFileSync(join(root, 'src/app/version.ts'), 'utf8'))?.[1]);
        let oldest: unknown;
        try {
          ({ oldest } = JSON.parse(readFileSync(join(publicDir, 'oldest.json'), 'utf8')) as { oldest?: unknown });
        } catch {
          // Said below.
        }
        if (Number.isInteger(oldest) && Number(oldest) >= 1 && Number(oldest) <= version) return;
        throw new Error(`public/oldest.json must hold a whole number from 1 to ${version}, the VERSION in src/app/version.ts. Anything higher asks for an update that doesn’t exist.`);
      },
    },
    VitePWA({
      // The service worker is ours, and so is registering it: see src/app/sw.ts and newVersion.ts.
      strategies: 'injectManifest',
      srcDir: 'src/app',
      filename: 'sw.ts',
      injectRegister: false,
      // Only the phone asks for the icons, when it installs Fofa.
      includeManifestIcons: false,
      // Vercel's test links ask who is there, and browsers ask for this one file without saying it.
      useCredentials: true,
      injectManifest: {
        // What starts and works without a connection. No letters she never uses, and no second
        // format of a font: every phone that can run Fofa reads woff2.
        globPatterns: ['index.html', 'assets/*.{js,css,png,svg,woff2}'],
        globIgnores: ['**/*-{vietnamese,cyrillic-ext,greek,symbols2}-*'],
        // So that the worker can tell a damaged file from the real one.
        manifestTransforms: [(files) => ({
          manifest: files.map((file) => ({
            ...file, revision: createHash('sha256').update(readFileSync(join(out, file.url))).digest('hex'),
          })),
        })],
      },
      manifest: {
        id: '/', name: 'Fofa', short_name: 'Fofa', description: 'Cake costs and prices.', lang: 'en',
        start_url: '/', scope: '/', display: 'standalone', background_color: '#ffe6ec', theme_color: '#ffe6ec',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // All styles in one file. When the ones of a screen are still coming, Safari doesn't know the fonts
  // that posters are drawn with, and drawing fails.
  build: { cssCodeSplit: false },
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/{domain,import,data}/**/*.test.ts'] } },
      {
        test: {
          name: 'db',
          include: ['tests/db/**/*.test.ts'],
          globalSetup: 'tests/db/setup.ts',
          fileParallelism: false,
          testTimeout: 15_000,
        },
      },
    ],
  },
});
