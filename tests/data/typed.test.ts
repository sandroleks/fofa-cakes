import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropAllTyped, dropTyped, keepTyped, readTyped, typedFor } from '../../src/data/typed';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type ShownCake } from '../../src/domain/types';
import { FakeStorage } from './storage';

const lemon: ShownCake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake', version: 3, myPrice: 65, after: 'x' };
const carrot: ShownCake = { ...lemon, id: 'carrot', name: 'Carrot cake' };

beforeEach(() => { vi.stubGlobal('localStorage', new FakeStorage()); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('a price she is typing', () => {
  it('is there in the same moment, with the cake as she saw it', () => {
    expect(keepTyped('a', lemon, 7)).toBe(true);
    expect(keepTyped('a', lemon, 75)).toBe(true);
    expect(typedFor('a')).toEqual([{ cake: lemon, price: 75, at: expect.any(String) }]);
  });

  it('is apart for each cake and each person, newest first', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') });
    keepTyped('a', lemon, 7);
    vi.advanceTimersByTime(1000);
    keepTyped('a', carrot, 8);
    keepTyped('ab', lemon, 9);
    expect(typedFor('a').map((typed) => typed.price)).toEqual([8, 7]);
    dropTyped('a', 'carrot');
    expect(typedFor('a').map((typed) => typed.price)).toEqual([7]);
    dropAllTyped('a');
    expect(typedFor('a')).toEqual([]);
    expect(typedFor('ab')).toHaveLength(1);
  });

  it.each([['an empty field', null], ['no number', NaN], ['zero', 0], ['less', -7], ['what shows as zero', 0.001], ['endless', Infinity], ['the price it has', 65]])(
    'leaves nothing to ask about with %s', (_what, price) => {
      keepTyped('a', lemon, 7);
      expect(keepTyped('a', lemon, price)).toBe(true);
      expect(typedFor('a')).toEqual([]);
    });

  it('is skipped but counted when it is damaged, and goes when she signs out', () => {
    localStorage.setItem('fofa-typed/a/lemon', '{"cake":');
    localStorage.setItem('fofa-typed/a/carrot', JSON.stringify({ cake: carrot, price: '7', at: '' }));
    expect(readTyped('a')).toEqual({ typed: [], damaged: 2 });
    dropAllTyped('a');
    expect(readTyped('a')).toEqual({ typed: [], damaged: 0 });
  });

  it('says so when this phone refuses storage', () => {
    vi.stubGlobal('localStorage', { setItem() { throw new Error('No.'); }, removeItem() { throw new Error('No.'); }, getItem() { throw new Error('No.'); } });
    expect(keepTyped('a', lemon, 7)).toBe(false);
    expect(typedFor('a')).toEqual([]);
    expect(() => dropTyped('a', 'lemon')).not.toThrow();
    vi.stubGlobal('localStorage', undefined);
    expect(keepTyped('a', lemon, 7)).toBe(false);
    expect(typedFor('a')).toEqual([]);
  });
});
