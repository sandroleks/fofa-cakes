import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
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
