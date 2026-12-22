import { describe, expect, it } from 'vitest';
import { answering } from '../../src/data/answers';

const server = (status: number, body: unknown = { code: 'X', message: 'from the server' }) =>
  answering(async () => new Response(JSON.stringify(body), { status }));
const AUTH = 'https://x.supabase.co/auth/v1/token?grant_type=refresh_token';
const REST = 'https://x.supabase.co/rest/v1/rpc/save_cake';
const code = async (response: Response) => ((await response.json()) as { code?: string }).code;

describe('answers that don’t say whether it was done', () => {
  it('turns a busy sign-in server into "no connection", not "signed out"', async () => {
    expect((await server(429)(AUTH)).status).toBe(503);
  });
  for (const status of [401, 408, 429, 500, 503, 504]) {
    it(`removes the code of a ${status} from the database, so it isn't read as a refusal`, async () => {
      const response = await server(status)(REST);
      expect(response.status).toBe(status);
      expect(await code(response)).toBe('');
    });
  }
  it('leaves refusals and successes as they are', async () => {
    for (const status of [200, 400, 403, 409]) expect(await code(await server(status)(REST))).toBe('X');
    expect((await server(400)(AUTH)).status).toBe(400);
  });
});
