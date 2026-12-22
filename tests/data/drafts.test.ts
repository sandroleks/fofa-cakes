import 'fake-indexeddb/auto';
import { createStore, get, set } from 'idb-keyval';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as drafts from '../../src/data/drafts';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake } from '../../src/domain/types';

const cake = (id: string, name: string): Cake => ({ ...newCake(id, DEFAULT_SETTINGS), name });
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

  it('skips a damaged draft without deleting it, and signing out removes it too', async () => {
    const store = createStore('fofa-drafts', 'drafts');
    await set('e/c1/edit', { cake: { id: 'c1', name: 'Half a cake' }, changedAt: 'x', source: 'edit' }, store);
    await drafts.keepDraft('e', cake('c2', 'Lemon'));
    await drafts.keepDraft('f', cake('c3', 'Fig'));
    expect((await drafts.allDrafts('e')).map((draft) => draft.cake.name)).toEqual(['Lemon']);
    expect(await drafts.readDrafts('e')).toMatchObject({ damaged: 1 });
    expect(await get('e/c1/edit', store)).toBeDefined();
    await drafts.dropAllDrafts('e');
    expect(await get('e/c1/edit', store)).toBeUndefined();
    expect(await drafts.allDrafts('f')).toHaveLength(1);
  });
});

describe('when this phone refuses storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports it instead of throwing', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    const refused = await import('../../src/data/drafts');
    expect(await refused.keepDraft('a', cake('c1', 'Lemon'))).toBe(false);
    expect(await refused.draftsFor('a', 'c1')).toEqual([]);
    expect(await refused.allDrafts('a')).toEqual([]);
    expect(await refused.readDrafts('a')).toBeNull();
    await expect(refused.dropDraft('a', 'c1')).resolves.toBeUndefined();
  });
});

describe('when this phone’s storage never answers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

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
