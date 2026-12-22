import 'fake-indexeddb/auto';
import { createStore, set } from 'idb-keyval';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deviceOutbox, type Entry } from '../../src/data/outbox';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS } from '../../src/domain/types';

const entry = (id: string, order: number): Entry => ({
  id, order, at: '2026-12-22T10:00:00.000Z', name: 'Lemon', sent: false,
  change: { type: 'cake', cake: { ...newCake('c', DEFAULT_SETTINGS), name: 'Lemon', after: 'x' } },
});
const DAY = 86_400_000;

describe('the outbox on this phone', () => {
  it('keeps each account apart, in the order made', async () => {
    const hers = deviceOutbox('a');
    expect(await hers.put(entry('2', 2))).toBe(true);
    await hers.put(entry('1', 1));
    await deviceOutbox('b').put(entry('3', 3));
    expect((await hers.load()).entries).toEqual([entry('1', 1), entry('2', 2)]);
    await hers.remove('1');
    expect((await hers.load()).entries.map((item) => item.id)).toEqual(['2']);
    await hers.clear();
    expect((await hers.load()).entries).toEqual([]);
    expect((await deviceOutbox('b').load()).entries).toHaveLength(1);
  });

  it('keeps the result of a finished change for 60 days', async () => {
    const outbox = deviceOutbox('c');
    await outbox.finish('new', { cakeId: 'c', version: 4, at: Date.now() });
    await outbox.finish('old', { cakeId: 'c', version: 2, at: Date.now() - 61 * DAY });
    expect([...(await outbox.load()).finished.keys()]).toEqual(['new']);
    expect([...(await outbox.load()).finished.keys()]).toEqual(['new']);
  });

  it('hands over what it can’t read instead of dropping it', async () => {
    const outbox = deviceOutbox('d');
    const store = createStore('fofa-outbox', 'changes');
    await set('d/change/bad', { id: 'bad', change: { type: 'cake', cake: { id: 'c9', name: 'Half a cake' } } }, store);
    const { entries, broken } = await outbox.load();
    expect(entries).toEqual([]);
    expect(broken).toMatchObject([{ id: 'bad', value: { change: { cake: { name: 'Half a cake' } } } }]);
    // Still there until someone has dealt with it.
    expect((await outbox.load()).broken).toHaveLength(1);
    await outbox.remove('bad');
    expect((await outbox.load()).broken).toHaveLength(0);
  });
});

describe('when this phone refuses storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says so instead of throwing', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    const refused = (await import('../../src/data/outbox')).deviceOutbox('a');
    expect(await refused.put(entry('1', 1))).toBe(false);
    expect((await refused.load()).entries).toEqual([]);
    await expect(refused.remove('1')).resolves.toBeUndefined();
  });
});
