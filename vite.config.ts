import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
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
