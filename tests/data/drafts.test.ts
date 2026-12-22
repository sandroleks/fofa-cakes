import 'fake-indexeddb/auto';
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

  it('finds and drops one draft', async () => {
    await drafts.keepDraft('a', cake('c1', 'Lemon'));
    expect((await drafts.findDraft('a', 'c1'))?.cake.name).toBe('Lemon');
    await drafts.dropDraft('a', 'c1');
    expect(await drafts.findDraft('a', 'c1')).toBeUndefined();
  });
});

describe('when this phone refuses storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports it instead of throwing', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    const refused = await import('../../src/data/drafts');
    expect(await refused.keepDraft('a', cake('c1', 'Lemon'))).toBe(false);
    expect(await refused.findDraft('a', 'c1')).toBeUndefined();
    expect(await refused.allDrafts('a')).toEqual([]);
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
      stuck.keepDraft('a', cake('c1', 'Lemon')), stuck.findDraft('a', 'c1'),
      stuck.allDrafts('a'), stuck.dropDraft('a', 'c1'),
    ]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await answers).toEqual([false, undefined, [], undefined]);
  });
});
