import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as drafts from '../../src/data/drafts';
import type { Draft } from '../../src/data/drafts';
import { newCake, sameCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type ShownCake } from '../../src/domain/types';
import { twins, unfinishedOnly } from '../../src/screens/EditCake/useDraft';
import { FakeStorage } from './storage';

// Only the rules are tested here: no app around them, and no connection.
vi.mock('../../src/data/store', () => ({}));

beforeEach(() => { vi.stubGlobal('localStorage', new FakeStorage()); });
afterEach(() => { vi.unstubAllGlobals(); });

const cake = (id: string, fields: Partial<ShownCake> = {}): ShownCake => ({ ...newCake(id, DEFAULT_SETTINGS), name: `Cake ${id}`, ...fields });
const draft = (made: ShownCake, source = 'edit'): Draft => ({ cake: made, source, changedAt: '2026-12-22T10:00:00.000Z' });
const open = (list: Draft[], stored: ShownCake[] = []) => unfinishedOnly(list, stored, DEFAULT_SETTINGS);

describe('what she has not finished', () => {
  it.each([
    ['an emptied field', { labourHours: NaN }],
    ['text in the tin field', { tinCm: NaN }],
    ['a row without a number', { lines: [{ ingredientId: 'flour', amount: NaN, unit: 'g' as const }] }],
    ['every number emptied', { labourHours: NaN, box: NaN, energy: NaN, delivery: NaN, markup: NaN, tinCm: NaN, myPrice: NaN }],
  ])('is there with %s, for a new cake and for a stored one', (_what, fields) => {
    const fresh = draft(cake('new', fields));
    const stored = cake('old', { version: 3 });
    const edit = draft({ ...stored, ...fields });
    expect(open([fresh, edit], [stored])).toEqual([fresh, edit]);
    expect(twins(edit, [fresh, edit])).toEqual([edit]);
    expect(sameCake(edit.cake, structuredClone(edit.cake))).toBe(true);
    expect(sameCake(edit.cake, stored)).toBe(false);
  });

  it('always contains a draft itself, whatever is in it', () => {
    const odd = draft({ ...cake('odd'), lines: [{ ingredientId: null, amount: null, unit: 'g' }], extra: {} } as unknown as ShownCake);
    expect(twins(odd, [odd])).toEqual([odd]);
    expect(open([draft(cake('first')), odd])).toContain(odd);
  });

  it('keeps two unfinished new cakes apart, also when they are equal', () => {
    const both = [draft(cake('one', { name: 'Honey', labourHours: NaN })), draft(cake('two', { name: 'Honey', labourHours: NaN }))];
    expect(open(both)).toEqual(both);
  });

  it('leaves out what is stored just so, and an empty new cake', () => {
    const stored = cake('old', { version: 3 });
    expect(open([draft(stored), draft(newCake('empty', DEFAULT_SETTINGS))], [stored])).toEqual([]);
  });

  it('offers a version that failed once, with the mark that clears both', () => {
    const mine = cake('old', { version: 3, name: 'Hers' });
    const failed = draft({ ...mine, after: 'x' }, 'x');
    const other = draft({ ...mine, name: 'Older', after: 'y' }, 'y');
    expect(open([draft(mine), failed, other], [cake('old', { version: 3 })])).toEqual([{ ...draft(mine), cake: failed.cake }, other]);
  });
});

describe('the stored cake her edit started from', () => {
  const base = cake('old', { version: 1 });
  const typed = { ...base, name: 'Hers', labourHours: NaN };
  const only = async (account: string) => (await drafts.draftsFor(account, 'old'))[0]!;

  it('is kept with the draft in one step, in both places', async () => {
    void drafts.keepDraft('a', typed, 'edit', undefined, base);
    const kept = Object.values(localStorage).filter((value): value is string => typeof value === 'string');
    expect(kept).toHaveLength(1);
    expect(kept[0]).toContain('"base":');
    expect(await only('a')).toMatchObject({ cake: typed, base });
    vi.stubGlobal('localStorage', new FakeStorage());
    expect(await only('a')).toMatchObject({ cake: typed, base });
  });

  it('moves on with the draft to a new version, and never without it', async () => {
    await drafts.keepDraft('b', typed, 'edit', undefined, base);
    const saved = { ...base, name: 'Saved', version: 2 };
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new Error('The page is gone.'); });
    void drafts.keepDraft('b', { ...typed, version: 2 }, 'edit', undefined, saved);
    await drafts.allDrafts('b');
    vi.restoreAllMocks();
    expect(await only('b')).toMatchObject({ cake: { ...typed, version: 2 }, base: saved });
    // From the browser's other place it is the old pair, not a mixture.
    await drafts.keepDraft('b2', typed, 'edit', undefined, base);
    const early = { ...localStorage };
    await drafts.keepDraft('b2', { ...typed, version: 2 }, 'edit', undefined, saved);
    vi.stubGlobal('localStorage', Object.assign(new FakeStorage(), early));
    expect(await only('b2')).toMatchObject({ cake: { version: 2 }, base: { version: 2 } });
  });

  it('may be missing, or damaged, without taking the draft with it', async () => {
    await drafts.keepDraft('c', typed);
    expect(await only('c')).not.toHaveProperty('base');
    await drafts.keepDraft('c', typed, 'edit', undefined, { id: 'old' } as never);
    expect((await only('c')).cake).toEqual(typed);
    expect(await only('c')).not.toHaveProperty('base');
  });

  it('doesn’t count when two drafts are compared, and comes from the editor’s', async () => {
    const own = { ...draft({ ...typed, labourHours: 2 }), base };
    const failed = draft({ ...typed, labourHours: 2, after: 'x' }, 'x');
    expect(twins(failed, [own, failed])).toEqual([own, failed]);
    for (const list of [[own, failed], [failed, own]]) {
      expect(open(list, [base])).toEqual([{ ...own, cake: failed.cake }]);
    }
    await drafts.keepDraft('d', own.cake, 'edit', undefined, base);
    expect(await drafts.dropIfSame('d', 'old', own.cake)).toEqual(['edit']);
  });
});
