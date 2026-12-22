import 'fake-indexeddb/auto';
import { createStore, set } from 'idb-keyval';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deviceOutbox, type Entry, type Outbox } from '../../src/data/outbox';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS } from '../../src/domain/types';

const entry = (id: string, order: number): Entry => ({
  id, order, at: '2026-12-22T10:00:00.000Z', name: 'Lemon',
  change: { type: 'cake', cake: { ...newCake('c', DEFAULT_SETTINGS), name: 'Lemon', after: 'x' } },
});
const DAY = 86_400_000;
const load = async (from: Outbox) => (await from.load())!;

describe('the outbox on this phone', () => {
  it('keeps each account apart, in the order made', async () => {
    const hers = deviceOutbox('a');
    expect(await hers.put(entry('2', 2))).toBe(true);
    await hers.put(entry('1', 1));
    await deviceOutbox('b').put(entry('3', 3));
    expect((await load(hers)).entries).toEqual([entry('1', 1), entry('2', 2)]);
    await hers.close('1');
    expect((await load(hers)).entries.map((item) => item.id)).toEqual(['2']);
    await hers.clear();
    expect((await load(hers)).entries).toEqual([]);
    expect((await load(deviceOutbox('b'))).entries).toHaveLength(1);
  });

  it('swaps a finished change for its result, and keeps that for 60 days', async () => {
    const outbox = deviceOutbox('c');
    await outbox.put(entry('new', 1));
    await outbox.finish('new', { version: 4, at: Date.now() });
    await outbox.finish('old', { version: 2, at: Date.now() - 61 * DAY });
    expect(await outbox.find('new')).toEqual({ entry: undefined, finished: { version: 4, at: expect.any(Number) } });
    expect((await load(outbox)).entries).toEqual([]);
    expect([...(await load(outbox)).finished.keys()]).toEqual(['new']);
    expect(await outbox.find('old')).toEqual({ entry: undefined, finished: undefined });
  });

  it('replaces a change by another in one step, or not at all, and leaves a note', async () => {
    const outbox = deviceOutbox('g');
    await outbox.put(entry('1', 1));
    // A function can't be stored, so this write fails halfway.
    expect(await outbox.put({ ...entry('2', 1), name: (() => {}) as never }, '1')).toBe(false);
    expect((await load(outbox)).entries).toEqual([entry('1', 1)]);
    expect(await outbox.put(entry('2', 1), '1')).toBe(true);
    expect((await load(outbox)).entries).toEqual([entry('2', 1)]);
    expect(await outbox.find('1')).toEqual({ entry: undefined, finished: { closed: true, at: expect.any(Number) } });
  });

  it('removes a closed change also when there is no room for the note', async () => {
    const outbox = deviceOutbox('h');
    await outbox.put(entry('1', 1));
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('Full.', 'QuotaExceededError');
    });
    await outbox.close('1');
    full.mockRestore();
    expect(await outbox.find('1')).toEqual({ entry: undefined, finished: undefined });
  });

  it('keeps a change that failed as failed', async () => {
    const outbox = deviceOutbox('e');
    const failed = { ...entry('1', 1), failed: { kind: 'refused' as const, message: 'No.', draft: false } };
    await outbox.put(entry('1', 1));
    await outbox.put(failed);
    expect((await load(outbox)).entries).toEqual([failed]);
  });

  it('hands over what it can’t read instead of dropping it', async () => {
    const outbox = deviceOutbox('d');
    const store = createStore('fofa-outbox', 'changes');
    await set('d/change/bad', { id: 'bad', change: { type: 'cake', cake: { id: 'c9', name: 'Half a cake' } } }, store);
    const { entries, broken } = await load(outbox);
    expect(entries).toEqual([]);
    expect(broken).toEqual([{ id: 'bad', name: 'Half a cake' }]);
    // Still there until someone has dealt with it.
    expect((await load(outbox)).broken).toHaveLength(1);
    await outbox.close('bad');
    expect((await load(outbox)).broken).toHaveLength(0);
  });
});

describe('when this phone refuses storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says so instead of throwing, or looking empty', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    const refused = (await import('../../src/data/outbox')).deviceOutbox('a');
    expect(await refused.put(entry('1', 1))).toBe(false);
    expect(await refused.load()).toBeNull();
    expect(await refused.find('1')).toBeNull();
    await expect(refused.close('1')).resolves.toBeUndefined();
  });

  it('can be read again once the phone answers', async () => {
    vi.resetModules();
    const working = indexedDB;
    const outbox = (await import('../../src/data/outbox')).deviceOutbox('f');
    await outbox.put(entry('1', 1));
    vi.resetModules();
    const again = (await import('../../src/data/outbox')).deviceOutbox('f');
    vi.useFakeTimers();
    // It never answers: no error either.
    vi.stubGlobal('indexedDB', { open: () => ({}) });
    const reading = again.load();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await reading).toBeNull();
    vi.useRealTimers();
    vi.stubGlobal('indexedDB', working);
    expect((await load(again)).entries).toHaveLength(1);
  });
});
