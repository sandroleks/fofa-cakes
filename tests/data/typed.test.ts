import 'fake-indexeddb/auto';
import { createStore, set } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropAllTyped, readTyped } from '../../src/data/typed';
import { createDamaged } from '../../src/data/damaged';
import { createTyping } from '../../src/data/typing';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type ShownCake } from '../../src/domain/types';
import { FakeStorage } from './storage';

const lemon: ShownCake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake', version: 3, myPrice: 65, after: 'x' };
const carrot: ShownCake = { ...lemon, id: 'carrot', name: 'Carrot cake' };
const field = {};

beforeEach(() => { vi.stubGlobal('localStorage', new FakeStorage()); });
afterEach(() => { vi.unstubAllGlobals(); });

/** A tab, as it is once it has read what was left. */
async function tab(account: string) {
  const typing = createTyping(account);
  await typing.start();
  const left = () => typing.left().map(({ cake, price }) => [cake.id, price]);
  return { ...typing, left };
}
/** Reading waits for every write before it. */
const written = (account: string) => readTyped(account);

describe('a price she is typing', () => {
  it('is on the phone in the same moment, and offered at the next start with the cake as she saw it', async () => {
    const first = await tab('a');
    expect(first.keep(field, lemon, 7)).toBe(true);
    expect(first.keep(field, lemon, 75)).toBe(true);
    expect(JSON.stringify(localStorage)).toContain('75');
    // Not while she is typing it.
    expect(first.left()).toEqual([]);
    const next = createTyping('a');
    await next.start();
    expect(next.left()).toEqual([{ cake: lemon, price: 75, at: expect.any(String) }]);
  });

  it('is still there when the browser was killed before it had written localStorage', async () => {
    const first = await tab('b');
    first.keep(field, lemon, 7);
    const early = structuredClone({ ...localStorage });
    first.keep(field, lemon, 75);
    await written('b');
    // What was on the disk is from before the last key, or nothing at all.
    vi.stubGlobal('localStorage', Object.assign(new FakeStorage(), early));
    expect((await tab('b')).left()).toEqual([['lemon', 75]]);
    vi.stubGlobal('localStorage', new FakeStorage());
    expect((await tab('b')).left()).toEqual([['lemon', 75]]);
  });

  it('does not come back from an old localStorage once she is done', async () => {
    const first = await tab('c');
    first.keep(field, lemon, 75);
    const early = structuredClone({ ...localStorage });
    first.done('lemon');
    await written('c');
    vi.stubGlobal('localStorage', Object.assign(new FakeStorage(), early));
    expect((await tab('c')).left()).toEqual([]);
  });

  it('does not come back after an emptied field, however soon the page goes away', async () => {
    const first = await tab('n');
    first.keep(field, lemon, 7);
    await written('n');
    // Only localStorage gets what she does in the last moment.
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new Error('The page is gone.'); });
    first.keep(field, lemon, null);
    await written('n');
    vi.restoreAllMocks();
    expect((await tab('n')).left()).toEqual([]);
    // And from then on it doesn't depend on localStorage either.
    await written('n');
    vi.stubGlobal('localStorage', new FakeStorage());
    expect((await tab('n')).left()).toEqual([]);
  });

  it('is gone for good when she dealt with its cake while it was being read', async () => {
    (await tab('o')).keep(field, lemon, 7);
    await written('o');
    const typing = createTyping('o');
    const reading = typing.start();
    typing.done('lemon');
    await reading;
    expect(typing.left()).toEqual([]);
    expect((await tab('o')).left()).toEqual([]);
  });

  it('is apart for each cake and each person, newest first', async () => {
    const first = await tab('d');
    first.keep(field, lemon, 7);
    first.keep(field, carrot, 8);
    (await tab('dd')).keep(field, lemon, 9);
    expect((await tab('d')).left()).toEqual([['carrot', 8], ['lemon', 7]]);
    await dropAllTyped('d');
    expect((await tab('d')).left()).toEqual([]);
    expect((await tab('dd')).left()).toEqual([['lemon', 9]]);
  });

  it.each([['an empty field', null], ['no number', NaN], ['zero', 0], ['less', -7], ['what shows as zero', 0.001], ['endless', Infinity], ['the price it has', 65]])(
    'leaves nothing to ask about with %s', async (what, price) => {
      const first = await tab(`e ${what}`);
      first.keep(field, lemon, 7);
      expect(first.keep(field, lemon, price)).toBe(true);
      expect((await tab(`e ${what}`)).left()).toEqual([]);
    });

  it('is offered again when its field goes away unfinished, and not when she was done', async () => {
    const { keep, leave, left, done } = await tab('f');
    keep(field, lemon, 7);
    keep({}, carrot, 8);
    leave(field);
    expect(left()).toEqual([['lemon', 7]]);
    // She opens it again.
    keep(field, lemon, 75);
    expect(left()).toEqual([]);
    done('lemon');
    leave(field);
    expect(left()).toEqual([]);
  });

  it('is not dropped by a tab that didn’t type it', async () => {
    const one = await tab('g');
    const other = await tab('g');
    one.keep(field, lemon, 7);
    other.done('lemon'); // a suggestion tapped there
    expect((await tab('g')).left()).toEqual([['lemon', 7]]);
    other.keep(field, lemon, 80);
    one.done('lemon');
    expect((await tab('g')).left()).toEqual([['lemon', 80]]);
    other.done('lemon');
    expect((await tab('g')).left()).toEqual([]);
  });

  it('is not offered when she types it again before the phone has answered', async () => {
    (await tab('h')).keep(field, lemon, 7);
    const typing = createTyping('h');
    const reading = typing.start();
    typing.keep(field, lemon, 8);
    typing.done('lemon');
    await reading;
    expect(typing.left()).toEqual([]);
  });
});

describe('what is damaged', () => {
  async function damagedOn(account: string) {
    const damaged = createDamaged(account);
    await damaged.start();
    return damaged;
  }

  it('is said for an unfinished recipe too', async () => {
    localStorage.setItem('fofa-drafts/r/lemon/edit', JSON.stringify({ cake: { id: 'lemon', name: 'Lemon cake' }, changedAt: 'x', source: 'edit' }));
    localStorage.setItem('fofa-drafts/r/carrot/edit', '{');
    const { reports, dismiss } = await damagedOn('r');
    expect(reports().map(({ text, what, about }) => [text, what, about]).sort()).toEqual([
      ['Couldn’t read a recipe you were entering.', 'unreadable', 'carrot'],
      ['Couldn’t read your unfinished changes to Lemon cake.', 'unreadable', 'lemon'],
    ]);
    for (const { id } of reports()) dismiss(id);
    expect(reports()).toEqual([]);
    expect((await damagedOn('r')).reports()).toEqual([]);
  });

  it('is said at the start, with its name if that is left, until she closes it', async () => {
    localStorage.setItem('fofa-typed/i/lemon', '{"cake":');
    localStorage.setItem('fofa-typed/i/carrot', JSON.stringify({ cake: carrot, price: '7', at: '' }));
    expect((await tab('i')).left()).toEqual([]);
    const { reports, dismiss } = await damagedOn('i');
    expect(reports().map(({ text }) => text).sort()).toEqual([
      'Couldn’t read a price you were typing.', 'Couldn’t read the price you were typing for Carrot cake.',
    ]);
    expect(reports().map(({ what, about }) => `${what} ${about}`).sort()).toEqual(['unreadable carrot', 'unreadable lemon']);
    for (const { id } of reports()) expect(dismiss(id)).toBe(true);
    expect(reports()).toEqual([]);
    expect(dismiss('another')).toBe(false);
    expect((await damagedOn('i')).reports()).toEqual([]);
  });

  it('doesn’t matter when the other copy is whole', async () => {
    (await tab('j')).keep(field, lemon, 7);
    await written('j');
    localStorage.setItem('fofa-typed/j/lemon', '{"cake":');
    expect((await tab('j')).left()).toEqual([['lemon', 7]]);
    expect((await damagedOn('j')).reports()).toEqual([]);
  });

  it('goes when she signs out', async () => {
    await set('k/lemon', 'nonsense', createStore('fofa-typed', 'typed'));
    expect((await readTyped('k')).damaged).toHaveLength(1);
    await dropAllTyped('k');
    expect((await readTyped('k')).damaged).toEqual([]);
  });
});

describe('when this phone refuses', () => {
  const refuse = () => { throw new Error('No.'); };

  it('one of the two, it is still kept', async () => {
    vi.stubGlobal('localStorage', { setItem: refuse, removeItem: refuse, getItem: refuse });
    const { keep } = await tab('l');
    keep(field, lemon, 7);
    await written('l');
    expect(keep(field, lemon, 75)).toBe(true);
    expect((await tab('l')).left()).toEqual([['lemon', 75]]);
  });

  it('both, it says so', async () => {
    vi.resetModules();
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('localStorage', undefined);
    const typing = (await import('../../src/data/typing')).createTyping('m');
    await typing.start();
    expect(typing.keep(field, lemon, 7)).toBe(false);
    await new Promise((resolve) => setTimeout(resolve));
    expect(typing.keep(field, lemon, 75)).toBe(false);
    expect(() => typing.done('lemon')).not.toThrow();
  });
});
