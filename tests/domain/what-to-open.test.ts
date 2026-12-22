import { describe, expect, it } from 'vitest';
import type { Draft } from '../../src/data/drafts';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake } from '../../src/domain/types';
import { goOnWith, whatToOpen, type Situation } from '../../src/screens/EditCake/whatToOpen';

const line = { ingredientId: 'flour', amount: 100, unit: 'g' as const };
const lemon: Cake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake', version: 3, lines: [line] };
const fresh = (id: string, name: string): Cake => ({ ...newCake(id, DEFAULT_SETTINGS), name });
const draft = (cake: Draft['cake'], more: Partial<Draft> = {}): Draft => ({ cake, source: 'edit', changedAt: '2026-12-22T10:00:00.000Z', ...more });
const situation = (more: Partial<Situation>): Situation => ({
  drafts: [], cakes: [lemon], settings: DEFAULT_SETTINGS, known: undefined, id: 'mine', spare: 'spare', noted: undefined,
  direct: null, mayStart: true, ...more,
});
const formOf = (more: Partial<Situation>) => {
  const decision = whatToOpen(situation(more));
  if (decision.kind !== 'form') throw new Error(`It is ${decision.kind}`);
  return decision.start;
};

describe('a cake she has', () => {
  it('opens as it is stored', () => {
    expect(formOf({ known: 'lemon', id: 'lemon' })).toMatchObject({ cake: lemon, base: lemon, unsaved: false, toSearch: false });
  });
  it('waits until the phone has been read', () => {
    expect(whatToOpen(situation({ known: 'lemon', id: 'lemon', drafts: null }))).toEqual({ kind: 'wait' });
  });
  it('isn’t started without a connection, and says when it is gone', () => {
    expect(whatToOpen(situation({ known: 'lemon', id: 'lemon', mayStart: false }))).toEqual({ kind: 'offline', cake: lemon });
    expect(whatToOpen(situation({ known: 'other', id: 'other' }))).toEqual({ kind: 'gone' });
  });
  it('is offered in her unsaved version, also without a connection', () => {
    const hers = draft({ ...lemon, name: 'Hers' }, { base: lemon });
    expect(whatToOpen(situation({ known: 'lemon', id: 'lemon', drafts: [hers], mayStart: false })))
      .toEqual({ kind: 'offer', draft: hers, older: false, stays: false });
  });
  it('says so when the recipe was changed after that version, but not when only the price was', () => {
    const hers = draft({ ...lemon, name: 'Hers' }, { base: lemon });
    const older = (now: Cake) => whatToOpen(situation({ known: 'lemon', id: 'lemon', drafts: [hers], cakes: [now] }));
    expect(older({ ...lemon, version: 4, tinCm: 24 })).toMatchObject({ kind: 'offer', older: true });
    expect(older({ ...lemon, version: 4, myPrice: 70 })).toMatchObject({ kind: 'offer', older: false });
  });
  it('opens her version without asking when she asked for it, unless it is behind and she only came back', () => {
    const hers = draft({ ...lemon, name: 'Hers' }, { base: lemon });
    const newer = [{ ...lemon, version: 4, tinCm: 24 }];
    const of = (asks: boolean, cakes = [lemon]) => whatToOpen(situation({ known: 'lemon', id: 'lemon', drafts: [hers], direct: { id: 'lemon', asks }, cakes }));
    expect(of(true)).toMatchObject({ kind: 'form', start: { cake: { name: 'Hers' }, unsaved: true } });
    expect(of(true, newer)).toMatchObject({ kind: 'offer', older: true });
    expect(of(false, newer)).toMatchObject({ kind: 'form' });
  });
});

describe('a new cake', () => {
  it('begins empty, under an id that isn’t taken', () => {
    expect(formOf({})).toMatchObject({ cake: { id: 'mine', version: 0, name: '' }, unsaved: false });
    expect(formOf({ id: 'lemon' }).cake.id).toBe('spare');
  });
  it('offers the one from before a reload first, also when it is stored by now', () => {
    const one = draft(fresh('one', 'One'));
    const two = draft(fresh('two', 'Two'));
    expect(whatToOpen(situation({ drafts: [one, two], id: 'two', noted: 'two' }))).toMatchObject({ kind: 'offer', draft: two });
    expect(whatToOpen(situation({ drafts: [one, two] }))).toMatchObject({ kind: 'offer', draft: one });
    const typedOn = draft({ ...lemon, name: 'Lemon and more' });
    expect(whatToOpen(situation({ drafts: [typedOn], id: 'lemon', noted: 'lemon' }))).toMatchObject({ kind: 'offer', draft: typedOn });
    // Without that, a stored cake has nothing to do with a new one.
    expect(whatToOpen(situation({ drafts: [typedOn] }))).toMatchObject({ kind: 'form' });
  });
  it('that was never saved opens at once by its own address', () => {
    expect(formOf({ known: 'one', id: 'one', drafts: [draft(fresh('one', 'One'))] })).toMatchObject({ cake: { name: 'One' }, unsaved: true });
  });
});

describe('a version she takes back', () => {
  const direct = { id: 'lemon', cake: { ...lemon, name: 'Taken back' }, base: lemon };
  it('opens', () => {
    expect(formOf({ known: 'lemon', id: 'lemon', direct })).toMatchObject({ cake: { name: 'Taken back' }, began: lemon, unsaved: true });
  });
  it('leaves a newer one alone, and may replace the one it goes on from', () => {
    const newer = draft({ ...lemon, name: 'Newer' }, { base: lemon });
    expect(whatToOpen(situation({ known: 'lemon', id: 'lemon', direct, drafts: [newer] }))).toMatchObject({ kind: 'offer', draft: newer, stays: true });
    expect(whatToOpen(situation({ known: 'lemon', id: 'lemon', direct: { ...direct, instead: newer.cake }, drafts: [newer] }))).toMatchObject({ kind: 'form' });
  });
});

describe('going on with a draft', () => {
  it('leads to the search once there are rows', () => {
    expect(goOnWith(draft(fresh('one', 'One')), situation({})).toSearch).toBe(false);
    expect(goOnWith(draft({ ...lemon, name: 'Hers' }, { base: lemon }), situation({})).toSearch).toBe(true);
  });
  it('takes the price from what is stored, and keeps the mark of a change that failed', () => {
    const now = { ...lemon, version: 4, myPrice: 70 };
    const hers = draft({ ...lemon, name: 'Hers', after: 'x' }, { base: lemon });
    const failed = draft(hers.cake, { source: 'x' });
    expect(goOnWith(hers, situation({ cakes: [now], drafts: [hers, failed] })))
      .toMatchObject({ cake: { name: 'Hers', version: 4, myPrice: 70, after: 'x' }, base: now, began: now, failed: 'x' });
  });
  it('of an earlier Fofa doesn’t know what it began with', () => {
    expect(goOnWith(draft({ ...lemon, name: 'Hers' }), situation({ cakes: [{ ...lemon, version: 4 }] })))
      .toMatchObject({ cake: { version: 3 }, began: undefined });
  });
});
