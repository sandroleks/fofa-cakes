import { execFileSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    api: { url: string; publicKey: string; adminKey: string; dbUrl: string };
  }
}

/** Reads the address and keys of the local Supabase. Never the hosted one. */
export default function setup(project: TestProject) {
  let output = '';
  try {
    output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: 'pipe' });
  } catch {
    // Not running: reported below.
  }
  const env = Object.fromEntries(
    [...output.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map((match) => [match[1], match[2]]),
  );
  const api = {
    url: env.API_URL ?? '', publicKey: env.ANON_KEY ?? '',
    adminKey: env.SERVICE_ROLE_KEY ?? '', dbUrl: env.DB_URL ?? '',
  };
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(api.url) || !api.publicKey || !api.adminKey || !api.dbUrl) {
    throw new Error('Local Supabase is not running. Start it with: npx supabase start');
  }
  project.provide('api', api);
}
