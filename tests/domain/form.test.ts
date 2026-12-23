import { describe, expect, it } from 'vitest';
import type { Draft } from '../../src/data/drafts';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type ShownCake } from '../../src/domain/types';
import { arrived, asAnother, chosen, goOn, hasArrived, notSaved, type Form } from '../../src/screens/EditCake/form';
import { comeBack, draftsBack, goneWith } from '../../src/screens/EditCake/unfinished';

const stored: Cake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake', myPrice: 70, weightLabel: 'old', version: 3 };
const typed: ShownCake = { ...stored, name: 'Lemon tart' };
const form: Form = { cake: typed, began: stored };

describe('the form after a save', () => {
  // She has taken her price back and changed the weight while the form was open.
  const saved: ShownCake = { ...typed, myPrice: 65, weightLabel: 'new', version: 5 };

  it('goes on from what is stored, with the price and texts of that, and keeps what she typed since', () => {
    const typedOn = { ...form, cake: { ...typed, name: 'Lemon tart, large' } };
    const { form: next, isDone } = arrived(typedOn, typed, saved);
    expect(isDone).toBe(false);
    expect(next.cake).toEqual({ ...saved, name: 'Lemon tart, large' });
    expect(next.began).toEqual(saved);
    expect(arrived(form, typed, saved).isDone).toBe(true);
  });

  it('that waits goes on from that, with its mark', () => {
    expect(goOn(form, { ...saved, version: 3, after: 'x' }).cake).toEqual({ ...saved, version: 3, after: 'x' });
    // It arrived by itself, and the price was changed after it.
    expect(hasArrived({ ...typed, after: 'x' }, { ...saved, myPrice: 80 })).toBe(true);
    expect(hasArrived({ ...typed, after: 'x' }, { ...saved, after: 'x' })).toBe(false);
    expect(hasArrived({ ...typed, after: 'x' }, { ...saved, name: 'Other' })).toBe(false);
  });

  it('that was refused keeps the mark of what failed', () => {
    const mine: ShownCake = { ...typed, weightLabel: 'new', after: 'x' };
    expect(notSaved(form, { kind: 'refused', message: '', mine })).toEqual({ form: { ...form, cake: mine, failed: 'x' } });
  });
});

describe('the form, when another device was faster', () => {
  const mine: ShownCake = { ...typed, after: 'x' };
  it('saves once more when only the price or the texts were changed', () => {
    const theirs = { ...stored, myPrice: 80, version: 4 };
    const { form: next, again } = notSaved(form, { kind: 'changed-elsewhere', mine, theirs });
    expect(again).toBe(theirs);
    expect(next).toMatchObject({ cake: { ...theirs, name: 'Lemon tart', after: 'x' }, began: theirs });
  });

  it('asks when the recipe was, and hers goes over theirs with their price', () => {
    const theirs = { ...stored, labourHours: 9, myPrice: 80, version: 4 };
    const { form: next, again } = notSaved(form, { kind: 'changed-elsewhere', mine, theirs });
    expect(again).toBeUndefined();
    expect(chosen(next, theirs, mine).cake).toEqual({ ...theirs, name: 'Lemon tart', labourHours: stored.labourHours, after: 'x' });
  });

  it('hers can become another cake', () => {
    expect(asAnother(form, 'new').cake).toEqual({ ...stored, name: 'Lemon tart', id: 'new', legacyId: null, version: 0 });
  });
});

describe('her drafts of a cake she deletes and brings back', () => {
  const draft: Draft = { cake: typed, base: stored, source: 'edit', changedAt: '2026-12-23T10:00:00.000Z' };
  const failed: Draft = { cake: { ...typed, after: 'x' }, source: 'x', changedAt: '2026-12-23T09:00:00.000Z' };

  it('go on from the version that came back when it is the same cake', () => {
    const restored = { ...stored, version: 5 };
    expect(draftsBack([draft, failed], [draft, failed], stored, restored)).toEqual([
      { ...draft, cake: { ...typed, version: 5 }, base: restored },
      { ...failed, cake: { ...typed, version: 5, after: 'x' } },
    ]);
  });

  it('stay as they were when another device had changed it, so that saving one asks her', () => {
    expect(draftsBack([draft], [draft], stored, { ...stored, labourHours: 9, version: 6 })).toEqual([]);
    expect(draftsBack([draft], [draft], stored, { ...stored, myPrice: 80, version: 6 })).toEqual([]);
  });

  it('never replace one that she has begun since', () => {
    const newer: Draft = { ...draft, cake: { ...typed, name: 'Newer' }, changedAt: '2026-12-23T12:00:00.000Z' };
    expect(draftsBack([draft], [newer], stored, { ...stored, version: 5 })).toEqual([]);
    expect(comeBack([draft, failed], [newer])).toEqual([failed]);
    expect(goneWith([draft, newer], '2026-12-23T11:00:00.000Z')).toEqual([draft]);
  });
});
