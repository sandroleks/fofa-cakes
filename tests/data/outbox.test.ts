import 'fake-indexeddb/auto';
import { createStore, set } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceOutbox, type Entry, type Outbox } from '../../src/data/outbox';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS } from '../../src/domain/types';
import { FakeStorage } from './storage';

const entry = (id: string, order: number): Entry => ({
  id, order, at: '2026-12-22T10:00:00.000Z', name: 'Lemon',
  change: { type: 'cake', cake: { ...newCake('c', DEFAULT_SETTINGS), name: 'Lemon', after: 'x' } },
});
const DAY = 86_400_000;
const load = (from: Outbox) => from.load();

beforeEach(() => { vi.stubGlobal('localStorage', new FakeStorage()); });
afterEach(() => vi.unstubAllGlobals());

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
    vi.stubGlobal('localStorage', undefined);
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

  it('removes a saved change also when there is no room for its result', async () => {
    const outbox = deviceOutbox('q');
    await outbox.put(entry('1', 1));
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('Full.', 'QuotaExceededError');
    });
    await outbox.finish('1', { version: 2, at: Date.now() });
    full.mockRestore();
    expect((await load(outbox)).entries).toEqual([]);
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

describe('a change in the moment she makes it', () => {
  it('is safe before the write is done, once, with what it replaces', async () => {
    const outbox = deviceOutbox('k');
    await outbox.put(entry('1', 1));
    outbox.hold(entry('2', 1), '1');
    // The page went away here. This is the next start.
    const next = deviceOutbox('k');
    expect((await load(next)).entries).toEqual([entry('2', 1)]);
    expect((await load(next)).entries).toEqual([entry('2', 1)]);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('does not come back when it was finished in the meantime', async () => {
    const outbox = deviceOutbox('l');
    await outbox.finish('1', { version: 2, at: Date.now() });
    outbox.hold(entry('1', 1));
    expect((await load(outbox)).entries).toEqual([]);
    expect(Object.keys(localStorage)).toEqual([]);
    // Nor when it is written once more.
    await outbox.put(entry('1', 1));
    expect((await load(outbox)).entries).toEqual([]);
  });

  it('is no longer held once it is written, closed, finished or forgotten', async () => {
    const outbox = deviceOutbox('m');
    for (const settle of [() => outbox.put(entry('1', 1)), () => outbox.close('2'), () => outbox.finish('3', { at: Date.now() }), () => outbox.clear()]) {
      ['1', '2', '3'].forEach((id) => outbox.hold(entry(id, 1)));
      await settle();
      expect(Object.keys(localStorage).length).toBeLessThan(3);
    }
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('is said when it is damaged', async () => {
    localStorage.setItem('fofa-outbox/n/9', '{"entry":');
    const outbox = deviceOutbox('n');
    expect((await load(outbox)).broken).toEqual([{ id: '9', name: undefined }]);
    await outbox.close('9');
    expect((await load(outbox)).broken).toEqual([]);
  });

  it('is kept there when IndexedDB refuses, and read at the next start', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    const refused = (await import('../../src/data/outbox')).deviceOutbox('o');
    expect(await refused.put(entry('1', 1))).toBe(true);
    expect(await refused.load()).toMatchObject({ entries: [entry('1', 1)], unreadable: true });
    await refused.finish('1', { at: Date.now() });
    expect((await refused.load()).entries).toEqual([]);
  });
});

describe('when this phone refuses storage', () => {
  it('says so instead of throwing, or looking empty', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('localStorage', undefined);
    const refused = (await import('../../src/data/outbox')).deviceOutbox('a');
    expect(await refused.put(entry('1', 1))).toBe(false);
    expect(await refused.load()).toMatchObject({ entries: [], unreadable: true });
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
    expect(await reading).toMatchObject({ entries: [], unreadable: true });
    vi.useRealTimers();
    vi.stubGlobal('indexedDB', working);
    expect((await load(again)).entries).toHaveLength(1);
  });
});
