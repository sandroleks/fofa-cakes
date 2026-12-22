import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { SaveResult } from '../../src/data/changes';
import { createSaver, explain, type Api } from '../../src/data/saver';
import type { Workspace } from '../../src/data/workspace';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient } from '../../src/domain/types';

const KEY = ['workspace', 'her'];

const flour: Ingredient = {
  id: 'flour', legacyId: 'f', name: 'Flour', price: 1, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
};
const lemon: Cake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake', version: 1, myPrice: 40 };
const carrot: Cake = { ...newCake('carrot', DEFAULT_SETTINGS), name: 'Carrot cake', version: 1 };
const stored = (): Workspace => ({ settings: DEFAULT_SETTINGS, ingredients: [flour], cakes: [lemon, carrot] });

/** Every call waits until the test answers it. */
function setup() {
  const calls: { name: string; args: unknown[]; answer: (value?: unknown) => void; fail: (problem: unknown) => void }[] = [];
  const call = (name: string) => (...args: unknown[]) => new Promise<never>((resolve, reject) => {
    calls.push({ name, args, answer: (value) => resolve(value as never), fail: reject });
  });
  const api: Api = {
    load: call('load'), cake: call('cake'), ingredient: call('ingredient'),
    settings: call('settings'), remove: call('remove'), restore: call('restore'),
  };
  const queryClient = new QueryClient();
  queryClient.setQueryData(KEY, stored());
  const saver = createSaver(queryClient, KEY, api);
  const cakes = () => saver.view()!.cakes;
  const price = () => cakes().find((cake) => cake.id === 'lemon')?.myPrice;
  return { saver, queryClient, calls, cakes, price };
}

/** Lets the queue and the query client catch up. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const saved = (version: number): SaveResult => ({ kind: 'saved', version });

describe('saving', () => {
  it('shows a change at once, and puts the stored value back when saving fails', async () => {
    const { saver, calls, price, cakes } = setup();
    const untouched = cakes()[1];
    const result = saver.cake({ ...lemon, myPrice: 48 });
    expect(price()).toBe(48);
    expect(cakes()[1]).toBe(untouched);
    await settle();
    calls[0]!.fail(new TypeError('Failed to fetch'));
    await expect(result).rejects.toThrow('Failed to fetch');
    expect(price()).toBe(40);
  });

  it('gives the second of two quick changes the version the first returned', async () => {
    const { saver, calls, price, cakes } = setup();
    const first = saver.cake({ ...lemon, myPrice: 48 });
    const second = saver.cake({ ...lemon, myPrice: 48, onMenu: true });
    await settle();
    expect(calls).toHaveLength(1);
    calls[0]!.answer(saved(2));
    await first;
    await settle();
    expect(calls[1]!.args[0]).toMatchObject({ version: 2, onMenu: true });
    calls[1]!.answer(saved(3));
    await second;
    expect(price()).toBe(48);
    expect(cakes()[0]).toMatchObject({ version: 3, onMenu: true });
  });

  it('does the same for a new cake saved twice', async () => {
    const { saver, calls, cakes } = setup();
    const cake = { ...newCake('new', DEFAULT_SETTINGS), name: 'Plum cake' };
    void saver.cake(cake);
    void saver.cake({ ...cake, name: 'Plum tart' });
    expect(cakes()).toHaveLength(3);
    await settle();
    calls[0]!.answer(saved(1));
    await settle();
    expect(calls[1]!.args[0]).toMatchObject({ version: 1, name: 'Plum tart' });
    calls[1]!.answer(saved(2));
    await settle();
    expect(cakes()[2]).toMatchObject({ name: 'Plum tart', version: 2 });
  });

  it('still sends the second change when the first one fails', async () => {
    const { saver, calls } = setup();
    const first = saver.cake({ ...lemon, myPrice: 48 });
    const second = saver.cake({ ...lemon, myPrice: 49 });
    await settle();
    calls[0]!.fail(new Error('no'));
    await expect(first).rejects.toThrow('no');
    await settle();
    expect(calls[1]!.args[0]).toMatchObject({ version: 1, myPrice: 49 });
    calls[1]!.answer(saved(2));
    await expect(second).resolves.toEqual(saved(2));
  });

  it('leaves an old copy old once nothing is waiting, so her other change is not overwritten', async () => {
    const { saver, calls } = setup();
    const first = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.answer(saved(2));
    await first;
    void saver.cake({ ...lemon, name: 'From an old draft' });
    await settle();
    expect(calls.filter((call) => call.name === 'cake')[1]!.args[0]).toMatchObject({ version: 1 });
  });

  it('never brings the old value back with a refetch', async () => {
    const { saver, queryClient, calls, price } = setup();
    let answerFetch!: (value: Workspace) => void;
    const refetch = () => queryClient.fetchQuery({
      queryKey: KEY, staleTime: 0, queryFn: () => new Promise<Workspace>((resolve) => { answerFetch = resolve; }),
    }).catch(() => {});
    const result = saver.cake({ ...lemon, myPrice: 48 });
    // A refetch that answers while the save is under way.
    void refetch();
    answerFetch(stored());
    await settle();
    expect(price()).toBe(48);
    // One that started before the reply, and answers after it.
    void refetch();
    calls[0]!.answer(saved(2));
    await result;
    answerFetch(stored());
    await settle();
    expect(price()).toBe(48);
  });

  it('puts the stored version in the cache when the cake was changed elsewhere', async () => {
    const { saver, calls, price, cakes } = setup();
    const theirs = { ...lemon, myPrice: 55, version: 7 };
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.answer({ kind: 'changed-elsewhere', theirs });
    await expect(result).resolves.toEqual({ kind: 'changed-elsewhere', theirs });
    expect(price()).toBe(55);

    const gone = saver.cake({ ...theirs, myPrice: 48 });
    await settle();
    calls.at(-1)!.answer({ kind: 'changed-elsewhere', theirs: null });
    await gone;
    expect(cakes().map((cake) => cake.id)).toEqual(['carrot']);
  });

  it('adds and changes ingredients and settings at once', async () => {
    const { saver, calls } = setup();
    void saver.ingredient({ ...flour, id: 'butter', legacyId: null, name: ' Butter ' });
    void saver.ingredient({ ...flour, price: 2 });
    void saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    expect(saver.view()!.ingredients.map((item) => [item.name, item.price])).toEqual([['Butter', 1], ['Flour', 2]]);
    expect(saver.view()!.settings.hourlyRate).toBe(20);
    await settle();
    calls[0]!.answer();
    await settle();
    expect(calls.map((call) => call.name).filter((name) => name !== 'load')).toEqual(['ingredient', 'ingredient']);
  });

  it('hides a cake at once, and shows it again when that fails', async () => {
    const { saver, calls, cakes } = setup();
    const result = saver.remove('cakes', 'lemon');
    expect(cakes().map((cake) => cake.id)).toEqual(['carrot']);
    await settle();
    calls[0]!.fail(new Error('no'));
    await expect(result).rejects.toThrow('no');
    expect(cakes().map((cake) => cake.id)).toEqual(['lemon', 'carrot']);
  });

  it('brings a cake back in its place, and refreshes before anything else is saved', async () => {
    const { saver, calls, cakes } = setup();
    void saver.remove('cakes', 'lemon');
    await settle();
    calls[0]!.answer();
    await settle();
    const restored = saver.restore('cakes', 'lemon');
    let done = false;
    void restored.then(() => { done = true; });
    expect(cakes().map((cake) => cake.id)).toEqual(['lemon', 'carrot']);
    expect(cakes()[0]!.version).toBe(3);
    void saver.cake({ ...cakes()[0]!, myPrice: 50 });
    await settle();
    calls.find((call) => call.name === 'restore')!.answer();
    await settle();
    // Restored, but not yet refreshed.
    expect(done).toBe(false);
    expect(calls.filter((call) => call.name === 'cake')).toHaveLength(0);
    calls.filter((call) => call.name === 'load').at(-1)!.answer({ ...stored(), cakes: [{ ...lemon, version: 3 }, carrot] });
    await restored;
    await settle();
    expect(calls.find((call) => call.name === 'cake')!.args[0]).toMatchObject({ version: 3, myPrice: 50 });
  });

  for (const before of ['nothing', 'a price change'] as const) {
    it(`takes an edit made right after Undo, while the delete is still on its way, after ${before}`, async () => {
      const { saver, calls, cakes } = setup();
      let version = 1;
      if (before === 'a price change') void saver.cake({ ...lemon, myPrice: 45 });
      void saver.remove('cakes', 'lemon');
      void saver.restore('cakes', 'lemon');
      const edit = saver.cake({ ...cakes()[0]!, myPrice: 50 });
      await settle();
      if (before === 'a price change') {
        calls.at(-1)!.answer(saved(version += 1));
        await settle();
      }
      calls.at(-1)!.answer(); // remove
      await settle();
      calls.at(-1)!.answer(); // restore
      await settle();
      calls.at(-1)!.answer({ ...stored(), cakes: [{ ...lemon, version: version + 2 }, carrot] }); // the reload
      await settle();
      expect(calls.at(-1)!.args[0]).toMatchObject({ version: version + 2, myPrice: 50 });
      calls.at(-1)!.answer(saved(version + 3));
      await expect(edit).resolves.toEqual(saved(version + 3));
    });
  }

  it('sends nothing more once closed', async () => {
    const { saver, calls } = setup();
    void saver.cake({ ...lemon, myPrice: 48 }).catch(() => {});
    const waiting = saver.settings(DEFAULT_SETTINGS);
    await settle();
    saver.close();
    calls[0]!.answer(saved(2));
    await expect(waiting).rejects.toThrow();
    expect(calls).toHaveLength(1);
    await saver.idle();
  });
});

describe('explain', () => {
  it('tells a refusal from a lost connection', () => {
    expect(explain({ code: '23514', message: 'check' })).toBe('Couldn’t save. Nothing was changed.');
    expect(explain({ code: '', message: 'TypeError: Failed to fetch' })).toBe('Not saved yet. Check your connection and try again.');
    expect(explain(new TypeError('Failed to fetch'))).toBe('Not saved yet. Check your connection and try again.');
    expect(explain(null)).toBe('Not saved yet. Check your connection and try again.');
  });
});
