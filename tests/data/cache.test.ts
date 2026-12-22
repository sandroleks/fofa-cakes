import 'fake-indexeddb/auto';
import { get, keys, set } from 'idb-keyval';
import { afterEach, expect, it, vi } from 'vitest';
import { cachePersister, closeCache, purgeCaches } from '../../src/data/cache';
import { withLimit } from '../../src/data/limit';

const client = (queries: number) => ({
  timestamp: Date.now(), buster: '1',
  clientState: {
    mutations: [],
    queries: Array.from({ length: queries }, () => ({
      queryHash: 'h', queryKey: ['workspace', 'a'],
      state: { data: { settings: { hourlyRate: 1, box: 0, energy: 0, delivery: 0, markup: 0, menuTitle: 'Menu' }, ingredients: [], cakes: [] }, status: 'error', error: {}, fetchStatus: 'fetching' },
    })),
  },
}) as never;
const written = () => new Promise((resolve) => setTimeout(resolve, 250));

afterEach(() => vi.useRealTimers());

it('keeps each account apart, and stores a failed refresh as a good copy', async () => {
  const persister = cachePersister('a');
  await persister.persistClient(client(1));
  await written();
  expect(await keys()).toEqual(['fofa-cache/a']);
  const restored = await persister.restoreClient();
  expect(restored!.clientState.queries[0]!.state).toMatchObject({ status: 'success', error: null, fetchStatus: 'idle' });
});

it('never writes an empty copy over a full one', async () => {
  const persister = cachePersister('a');
  await persister.persistClient(client(0));
  await written();
  expect((await persister.restoreClient())!.clientState.queries).toHaveLength(1);
});

it('deletes every other account’s copy, and nothing writes it back', async () => {
  const before = cachePersister('a');
  await set('fofa-cache/b', 'x');
  await set('other', 'y');
  await purgeCaches('b');
  expect((await keys()).sort()).toEqual(['fofa-cache/b', 'other']);
  await before.persistClient(client(1));
  await written();
  expect(await get('fofa-cache/a')).toBeUndefined();
  await purgeCaches(null);
  expect(await keys()).toEqual(['other']);
  closeCache();
});

it('gives up on storage that never answers', async () => {
  vi.useFakeTimers();
  const answer = withLimit(new Promise<string>(() => {}), 'nothing');
  await vi.advanceTimersByTimeAsync(3000);
  expect(await answer).toBe('nothing');
});

const copy = (data: unknown) => JSON.stringify({
  timestamp: 1, buster: '2',
  clientState: { mutations: [], queries: [{ queryHash: 'h', queryKey: ['workspace', 'a'], state: { data } }] },
});
const settings = { hourlyRate: 1, box: 0, energy: 0, delivery: 0, markup: 0, menuTitle: 'M' };
for (const [what, stored] of [
  ['another shape', copy({ cakes: 'none' })],
  ['a cake without its lines', copy({ settings, ingredients: [], cakes: [{ id: 'c', name: 'C' }] })],
  ['no state at all', '{"timestamp":1}'],
  ['something that isn’t JSON', '{oops'],
] as const) {
  it(`drops a copy with ${what}`, async () => {
    const persister = cachePersister('a');
    await set('fofa-cache/a', stored);
    expect(await persister.restoreClient()).toBeUndefined();
    expect(await get('fofa-cache/a')).toBeUndefined();
  });
}
