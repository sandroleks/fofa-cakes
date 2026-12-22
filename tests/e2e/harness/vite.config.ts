// The browser tests' own page: the whole app, plus the save hooks on `window`.
// It has its own config, so nothing can put it into the production build.
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));
const project = fileURLToPath(new URL('../../..', import.meta.url));

export default defineConfig({
  root: here,
  plugins: [react()],
  cacheDir: `${project}node_modules/.vite-harness`,
  server: { fs: { allow: [project] } },
});
