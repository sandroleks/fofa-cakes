// Later releases of Fofa for the tests about updates: the same app, with every screen changed a little,
// so that its files have other names. `window.fofaNext` tells which of them are running.
//
//   FOFA_RELEASE=next npx vite build --config tests/e2e/next.config.ts
import { relative } from 'node:path';
import { defineConfig, mergeConfig } from 'vite';
import config from '../../vite.config';

const release = process.env.FOFA_RELEASE ?? 'next';
/** Releases that should never have come out. */
const BAD: Record<string, string> = {
  /** Fails at once. */
  throws: 'throw new Error("a broken release");',
  /** Never gets further, but the page still answers. */
  waits: 'await new Promise(() => {});',
  /** Keeps the processor busy for ever: only closing the app helps. */
  hangs: 'for (;;);',
};

export default defineConfig(mergeConfig(config, {
  plugins: [{
    name: 'a-newer-version',
    enforce: 'pre',
    transform(code: string, id: string) {
      const file = relative(process.cwd(), id);
      // It knows the changed database.
      if (file === 'src/app/version.ts') return code.replace(/VERSION = \d+/, 'VERSION = 100');
      // A test can make React give up, by `window.fofaFalls`, at the next screen.
      if (file === 'src/app/App.tsx') return code.replace('function Shell() {', "function Shell() { if ('fofaFalls' in globalThis) throw new Error('It falls');");
      if (!/^src\/(app\/main|artwork\/.*|screens\/.*)\.tsx?$/.test(file)) return;
      const first = file === 'src/app/main.tsx' ? BAD[release] ?? '' : '';
      return `${first}${code}\n;(globalThis.fofaNext ??= []).push(${JSON.stringify(`${release} ${file}`)});`;
    },
  }],
}));
