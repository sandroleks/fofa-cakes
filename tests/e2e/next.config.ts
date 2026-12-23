// A newer version of Fofa for the tests about updates: the same app, with every screen changed a
// little, so that its files have other names. `window.fofaNext` tells which of them are running.
import { relative } from 'node:path';
import { defineConfig, mergeConfig } from 'vite';
import config from '../../vite.config';

export default defineConfig(mergeConfig(config, {
  plugins: [{
    name: 'a-newer-version',
    enforce: 'pre',
    transform(code: string, id: string) {
      const file = relative(process.cwd(), id);
      if (!/^src\/(app\/main|artwork\/.*|screens\/.*)\.tsx?$/.test(file)) return;
      return `${code}\n;(globalThis.fofaNext ??= []).push(${JSON.stringify(file)});`;
    },
  }],
}));
