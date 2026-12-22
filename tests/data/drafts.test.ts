import 'fake-indexeddb/auto';
import { createStore, get, set } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as drafts from '../../src/data/drafts';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake } from '../../src/domain/types';
import { FakeStorage } from './storage';

const cake = (id: string, name: string): Cake => ({ ...newCake(id, DEFAULT_SETTINGS), name });
beforeEach(() => { vi.stubGlobal('localStorage', new FakeStorage()); });
afterEach(() => { vi.unstubAllGlobals(); });

const pause = () => new Promise((done) => setTimeout(done, 5));

describe('drafts', () => {
  it('keeps each person apart and lists the newest first', async () => {
    expect(await drafts.keepDraft('a', cake('c1', 'Lemon'))).toBe(true);
    await pause();
    expect(await drafts.keepDraft('a', cake('c2', 'Carrot'))).toBe(true);
    await pause();
    expect(await drafts.keepDraft('b', cake('c3', 'Fig'))).toBe(true);
    expect((await drafts.allDrafts('a')).map((draft) => draft.cake.name)).toEqual(['Carrot', 'Lemon']);
    expect((await drafts.allDrafts('b')).map((draft) => draft.cake.name)).toEqual(['Fig']);
  });

  it('keeps the editor’s draft and those of failed changes side by side, by the time they were made', async () => {
    await drafts.keepDraft('d', cake('c1', 'From the editor'), 'edit', '2026-12-22T11:00:00.000Z');
    await drafts.keepDraft('d', cake('c1', 'Failed first'), 'x1', '2026-12-22T10:00:00.000Z');
    await drafts.keepDraft('d', cake('c1', 'Failed last'), 'x2', '2026-12-22T12:00:00.000Z');
    await drafts.keepDraft('d', cake('c2', 'Another cake'));
    const names = async () => (await drafts.draftsFor('d', 'c1')).map((draft) => draft.cake.name);
    expect(await names()).toEqual(['Failed last', 'From the editor', 'Failed first']);
    await drafts.dropDraft('d', 'c1', 'x2');
    expect(await names()).toEqual(['From the editor', 'Failed first']);
    await drafts.dropDraft('d', 'c1');
    expect(await names()).toEqual(['Failed first']);
  });

  it('drops only what is the same as the cake, whatever it was made from', async () => {
    const lemon = cake('c1', 'Lemon');
    await drafts.keepDraft('g', { ...lemon, version: 3, after: 'x' });
    await drafts.keepDraft('g', lemon, 'x1');
    await drafts.keepDraft('g', cake('c1', 'Lime'), 'x2');
    await drafts.keepDraft('h', lemon);
    expect((await drafts.dropIfSame('g', 'c1', lemon)).sort()).toEqual(['edit', 'x1']);
    expect((await drafts.allDrafts('g')).map((draft) => draft.cake.name)).toEqual(['Lime']);
    expect(await drafts.allDrafts('h')).toHaveLength(1);
  });

  it('takes changes from another screen in the moment of the call, and what she types later stays', async () => {
    const lemon = cake('c1', 'Lemon');
    await drafts.keepDraft('m', lemon);
    await drafts.keepDraft('m', cake('c2', 'Carrot'));
    const done = drafts.changeDrafts('m', 'c1', (draft) => ({ ...draft, cake: { ...draft.cake, weightLabel: '1 kg' } }));
    expect(localStorage.getItem('fofa-drafts/m/c1/edit')).toContain('1 kg');
    const typed = drafts.keepDraft('m', { ...lemon, name: 'Lime', weightLabel: '1 kg' });
    await Promise.all([done, typed]);
    // As after the browser was killed: only IndexedDB is left.
    vi.stubGlobal('localStorage', new FakeStorage());
    expect((await drafts.allDrafts('m')).map(({ cake: { name, weightLabel } }) => [name, weightLabel]).sort())
      .toEqual([['Carrot', ''], ['Lime', '1 kg']]);
  });

  it('never drops what she typed while it was looking', async () => {
    const lemon = cake('c1', 'Lemon');
    await drafts.keepDraft('i', lemon);
    await Promise.all([drafts.dropIfSame('i', 'c1', lemon), drafts.keepDraft('i', cake('c1', 'Lemon tart'))]);
    expect((await drafts.allDrafts('i')).map((draft) => draft.cake.name)).toEqual(['Lemon tart']);
  });

  it('skips a damaged draft without deleting it, and signing out removes it too', async () => {
    const store = createStore('fofa-drafts', 'drafts');
    await set('e/c1/edit', { cake: { id: 'c1', name: 'Half a cake' }, changedAt: 'x', source: 'edit' }, store);
    await drafts.keepDraft('e', cake('c2', 'Lemon'));
    await drafts.keepDraft('f', cake('c3', 'Fig'));
    expect((await drafts.allDrafts('e')).map((draft) => draft.cake.name)).toEqual(['Lemon']);
    expect(await drafts.readDrafts('e')).toMatchObject({ damaged: [{ name: 'Half a cake' }], unreadable: false });
    expect(await get('e/c1/edit', store)).toBeDefined();
    await drafts.dropAllDrafts('e');
    expect(await get('e/c1/edit', store)).toBeUndefined();
    expect(await drafts.allDrafts('f')).toHaveLength(1);
  });
});

describe('a recipe she is typing', () => {
  it('is there in the same moment, with a field that holds no number yet', async () => {
    void drafts.keepDraft('k', { ...cake('c1', 'Lem'), labourHours: NaN });
    expect(JSON.stringify(localStorage)).toContain('Lem');
    const [draft] = await drafts.draftsFor('k', 'c1');
    expect(draft!.cake.labourHours).toBeNaN();
    // The page went away before IndexedDB had it.
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new Error('The page is gone.'); });
    void drafts.keepDraft('k', { ...cake('c1', 'Lemon'), labourHours: NaN });
    await drafts.allDrafts('k');
    vi.restoreAllMocks();
    const [late] = await drafts.draftsFor('k', 'c1');
    expect(late!.cake).toMatchObject({ name: 'Lemon', labourHours: NaN });
    // Once read, it is in both places.
    await drafts.allDrafts('k');
    vi.stubGlobal('localStorage', new FakeStorage());
    expect((await drafts.draftsFor('k', 'c1'))[0]!.cake.name).toBe('Lemon');
  });

  it('survives a killed browser that had not written localStorage', async () => {
    void drafts.keepDraft('l', cake('c1', 'Lem'));
    const early = { ...localStorage };
    await drafts.keepDraft('l', cake('c1', 'Lemon'));
    vi.stubGlobal('localStorage', Object.assign(new FakeStorage(), early));
    expect((await drafts.allDrafts('l')).map((draft) => draft.cake.name)).toEqual(['Lemon']);
  });

  it('does not come back from an old localStorage once it was saved or dropped', async () => {
    const [saved, dropped] = [cake('c1', 'Saved'), cake('c2', 'Dropped')];
    await drafts.keepDraft('m', saved);
    await drafts.keepDraft('m', dropped);
    const early = { ...localStorage };
    expect(await drafts.dropIfSame('m', 'c1', saved)).toEqual(['edit']);
    await drafts.dropDraft('m', 'c2');
    vi.stubGlobal('localStorage', Object.assign(new FakeStorage(), early));
    expect(await drafts.allDrafts('m')).toEqual([]);
    // Nor when only localStorage heard of it.
    await drafts.keepDraft('m', dropped);
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new Error('The page is gone.'); });
    void drafts.dropDraft('m', 'c2');
    await drafts.allDrafts('m');
    vi.restoreAllMocks();
    expect(await drafts.allDrafts('m')).toEqual([]);
  });

  it('can be typed again after it was dropped, also when the phone’s clock went back', async () => {
    await drafts.keepDraft('n', cake('c1', 'Lemon'));
    await drafts.dropDraft('n', 'c1');
    vi.useFakeTimers({ now: new Date('2020-01-01'), toFake: ['Date'] });
    vi.resetModules();
    const later = await import('../../src/data/drafts');
    await later.keepDraft('n', cake('c1', 'Lime'));
    expect((await later.allDrafts('n')).map((draft) => draft.cake.name)).toEqual(['Lime']);
    await later.dropDraft('n', 'c1');
    expect(await later.allDrafts('n')).toEqual([]);
    vi.useRealTimers();
  });

  it('stays dropped when neither place has room for the mark', async () => {
    const [discarded, saved] = [cake('c1', 'Lemon'), cake('c2', 'Carrot')];
    await drafts.keepDraft('p', discarded);
    await drafts.keepDraft('p', saved);
    const { setItem } = FakeStorage.prototype;
    const full = () => { throw new DOMException('Full.', 'QuotaExceededError'); };
    FakeStorage.prototype.setItem = full;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(full);
    vi.spyOn(IDBCursor.prototype, 'update').mockImplementation(full);
    await drafts.dropDraft('p', 'c1');
    expect(await drafts.dropIfSame('p', 'c2', saved)).toEqual(['edit']);
    FakeStorage.prototype.setItem = setItem;
    vi.restoreAllMocks();
    expect(await drafts.allDrafts('p')).toEqual([]);
    vi.stubGlobal('localStorage', new FakeStorage());
    expect(await drafts.allDrafts('p')).toEqual([]);
  });

  it('is kept when only one of the two places works', async () => {
    vi.stubGlobal('localStorage', undefined);
    expect(await drafts.keepDraft('o', cake('c1', 'Lemon'))).toBe(true);
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('localStorage', new FakeStorage());
    const half = await import('../../src/data/drafts');
    expect(await half.keepDraft('o', cake('c2', 'Carrot'))).toBe(true);
    expect(await half.readDrafts('o')).toMatchObject({ drafts: [{ cake: { name: 'Carrot' } }], unreadable: true });
    expect(await half.dropIfSame('o', 'c2', cake('c2', 'Carrot'))).toEqual(['edit']);
    expect(await half.allDrafts('o')).toEqual([]);
  });
});

describe('when this phone refuses storage', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', undefined); });

  it('reports it instead of throwing', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    const refused = await import('../../src/data/drafts');
    expect(await refused.keepDraft('a', cake('c1', 'Lemon'))).toBe(false);
    expect(await refused.draftsFor('a', 'c1')).toEqual([]);
    expect(await refused.allDrafts('a')).toEqual([]);
    expect(await refused.readDrafts('a')).toEqual({ drafts: [], damaged: [], unreadable: true });
    await expect(refused.dropDraft('a', 'c1')).resolves.toBeUndefined();
  });
});

describe('when this phone’s storage never answers', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', undefined); });
  afterEach(() => { vi.useRealTimers(); });

  it('gives up after 3 seconds instead of waiting for ever', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', { open: () => ({}) });
    vi.useFakeTimers();
    const stuck = await import('../../src/data/drafts');
    const answers = Promise.all([
      stuck.keepDraft('a', cake('c1', 'Lemon')), stuck.draftsFor('a', 'c1'),
      stuck.allDrafts('a'), stuck.dropDraft('a', 'c1'),
    ]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await answers).toEqual([false, [], [], undefined]);
  });
});
