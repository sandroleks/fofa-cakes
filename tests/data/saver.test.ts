import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { SaveResult } from '../../src/data/changes';
import type { Entry, Finished, Outbox } from '../../src/data/outbox';
import { createSaver, explain, type Api } from '../../src/data/saver';
import type { Workspace } from '../../src/data/workspace';
import { newCake, sameCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient, type ShownCake } from '../../src/domain/types';

const KEY = ['workspace', 'her'];

const flour: Ingredient = {
  id: 'flour', legacyId: 'f', name: 'Flour', price: 1, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
};
const lemon: Cake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake', version: 1, myPrice: 40 };
const carrot: Cake = { ...newCake('carrot', DEFAULT_SETTINGS), name: 'Carrot cake', version: 1 };
const stored = (): Workspace => ({ settings: DEFAULT_SETTINGS, ingredients: [flour], cakes: [lemon, carrot] });

/** What stays on the phone, so that a second saver can be started on it. */
function phone({ refusing = false } = {}) {
  const entries = new Map<string, Entry>();
  const finished = new Map<string, Finished>();
  const broken: { id: string; value: unknown }[] = [];
  const drafts = new Map<string, { cake: ShownCake; changedAt: string }>();
  const outbox: Outbox = {
    load: async () => ({
      entries: structuredClone([...entries.values()]).sort((a, b) => a.order - b.order),
      finished: new Map(finished), broken: [...broken],
    }),
    put: async (entry) => {
      if (!refusing) entries.set(entry.id, structuredClone(entry));
      return !refusing;
    },
    remove: async (id) => {
      entries.delete(id);
      const at = broken.findIndex((item) => item.id === id);
      if (at !== -1) broken.splice(at, 1);
    },
    finish: async (id, result) => { finished.set(id, result); },
    clear: async () => { entries.clear(); },
  };
  return {
    outbox, entries, finished, broken,
    drafts: {
      find: async (id: string) => drafts.get(id),
      keep: async (cake: ShownCake) => {
        drafts.set(cake.id, { cake: structuredClone(cake), changedAt: new Date().toISOString() });
        return true;
      },
      all: drafts,
    },
  };
}

type Call = { name: string; args: unknown[]; answer(value?: unknown): void; fail(problem: unknown): void };
const offline = () => new TypeError('Failed to fetch');
const refusal = () => Object.assign(new Error('check'), { code: '23514' });

/** Every call to the database waits until the test answers it. */
function setup({ device = phone(), limit = 2000, owner = async () => true } = {}) {
  const calls: Call[] = [];
  const call = (name: string) => (...args: unknown[]) => new Promise<never>((resolve, reject) => {
    calls.push({ name, args, answer: (value) => resolve(value as never), fail: reject });
  });
  const api: Api = {
    load: call('load'), cake: call('cake'), ingredient: call('ingredient'),
    settings: call('settings'), remove: call('remove'), restore: call('restore'),
  };
  const queryClient = new QueryClient();
  queryClient.setQueryData(KEY, stored());
  const saver = createSaver(queryClient, KEY, api, { outbox: device.outbox, drafts: device.drafts, owner, limit });
  saver.setAllowed(true);
  saver.setSending(true);
  void saver.start();
  const cakes = () => saver.view()!.cakes;
  const shown = (id = 'lemon') => cakes().find((cake) => cake.id === id)!;
  const sent = (name = 'cake') => calls.filter((item) => item.name === name);
  const last = () => calls.at(-1)!;
  /** The version each cake was sent with. */
  const versions = () => sent().map((item) => (item.args[0] as Cake).version);
  return { saver, queryClient, calls, cakes, shown, sent, last, versions, device };
}

/** Lets the queue, the storage and the query client catch up. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const saved = (version: number): SaveResult => ({ kind: 'saved', version });
const theirs = (version: number, myPrice = 55): SaveResult => ({ kind: 'changed-elsewhere', theirs: { ...lemon, version, myPrice } });

describe('a change', () => {
  it('is kept on the phone and shown, then sent', async () => {
    const { saver, calls, shown, cakes, device } = setup();
    const untouched = cakes()[1];
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    expect(shown().myPrice).toBe(48);
    expect(cakes()[1]).toBe(untouched);
    expect([...device.entries.values()]).toMatchObject([{ name: 'Lemon cake', sent: true }]);
    expect(saver.state()).toMatchObject({ kind: 'saving', names: ['Lemon cake'], kept: true });
    calls[0]!.answer(saved(2));
    await expect(result).resolves.toEqual(saved(2));
    expect(shown()).toMatchObject({ myPrice: 48, version: 2 });
    expect(shown()).not.toHaveProperty('after');
    expect(device.entries.size).toBe(0);
    expect(saver.state()).toMatchObject({ kind: 'idle', names: [] });
  });

  it('shows the version it started from and carries the id of the change, never a guess', async () => {
    const { saver, shown, device, sent } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    expect(shown().version).toBe(1);
    expect(shown().after).toBe([...device.entries.keys()][0]);
    expect(sameCake(shown(), { ...lemon, myPrice: 48 })).toBe(true);
    expect(sent()[0]!.args[0]).not.toHaveProperty('after');
  });

  it('goes back when the database refuses it', async () => {
    const { saver, calls, shown, device, sent } = setup();
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.fail(refusal());
    await expect(result).rejects.toThrow('check');
    expect(shown().myPrice).toBe(40);
    expect(device.entries.size).toBe(0);
    expect(sent()).toHaveLength(1);
    // The caller was told, so nothing else is.
    expect(saver.problems()).toEqual([]);
  });

  it('stays, and is sent again, when there is no clear answer', async () => {
    const { saver, calls, shown, device, versions } = setup();
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.fail(offline());
    await expect(result).resolves.toEqual({ kind: 'waiting' });
    expect(shown().myPrice).toBe(48);
    expect(device.entries.size).toBe(1);
    expect(saver.state().kind).toBe('waiting');
    saver.kick();
    await settle();
    expect(versions()).toEqual([1, 1]);
    calls[1]!.answer(saved(2));
    await settle();
    expect(shown()).toMatchObject({ myPrice: 48, version: 2 });
    expect(saver.state().kind).toBe('idle');
  });

  it('that hangs is given up on after the limit, without holding up the next callers', async () => {
    const { saver, calls, shown, sent } = setup({ limit: 30 });
    const first = saver.cake({ ...lemon, myPrice: 48 });
    const second = saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    await expect(first).resolves.toEqual({ kind: 'waiting' });
    await expect(second).resolves.toEqual({ kind: 'waiting' });
    saver.kick();
    await settle();
    expect(sent()).toHaveLength(2);
    // The first request answering at last changes nothing; the second try counts.
    calls[0]!.fail(refusal());
    calls[1]!.answer(saved(2));
    await settle();
    expect(shown().myPrice).toBe(48);
    expect(saver.problems()).toEqual([]);
  });

  it('that hangs for a new caller is tried again first', async () => {
    const { saver, calls } = setup({ limit: 30 });
    await saver.cake({ ...lemon, myPrice: 48 });
    void saver.settings(DEFAULT_SETTINGS);
    await settle();
    expect(calls.map((item) => item.name)).toEqual(['cake', 'cake']);
  });
});

describe('versions', () => {
  it('gives a second quick change the version the first returned', async () => {
    const { saver, calls, shown, versions } = setup();
    const first = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const second = saver.cake({ ...shown(), onMenu: true });
    await settle();
    calls[0]!.answer(saved(2));
    await expect(first).resolves.toEqual(saved(2));
    await settle();
    expect(versions()).toEqual([1, 2]);
    calls.at(-1)!.answer(saved(3));
    await expect(second).resolves.toEqual(saved(3));
    expect(shown()).toMatchObject({ myPrice: 48, onMenu: true, version: 3 });
  });

  it('does the same when the first reply was lost', async () => {
    const { saver, calls, shown, versions } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.fail(offline());
    await settle();
    const second = saver.cake({ ...shown(), onMenu: true });
    await settle();
    // The first again, and the database recognises it as arrived.
    expect(versions()).toEqual([1, 1]);
    calls.at(-1)!.answer(saved(2));
    await settle();
    expect(versions()).toEqual([1, 1, 2]);
    calls.at(-1)!.answer(saved(3));
    await expect(second).resolves.toEqual(saved(3));
  });

  it('takes a copy opened during a slow save, saved after it arrived', async () => {
    const { saver, calls, shown, versions } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const copy = shown();
    calls[0]!.answer(saved(2));
    await settle();
    void saver.cake({ ...copy, name: 'Lemon drizzle' });
    await settle();
    expect(versions()).toEqual([1, 2]);
  });

  it('never overwrites the other phone with a copy opened during the wait', async () => {
    const { saver, calls, shown, versions } = setup();
    void saver.cake({ ...lemon, myPrice: 48 }).then(() => {});
    await settle();
    const copy = shown();
    // Someone else saved first and got version 2.
    calls[0]!.answer(theirs(2));
    await settle();
    const result = saver.cake({ ...copy, name: 'Lemon drizzle' });
    await settle();
    expect(versions()).toEqual([1, 1]);
    calls.at(-1)!.answer(theirs(2));
    await expect(result).resolves.toMatchObject({ kind: 'changed-elsewhere', theirs: { myPrice: 55 }, mine: { name: 'Lemon drizzle' } });
    expect(shown()).toMatchObject({ myPrice: 55, name: 'Lemon cake' });
  });
});

describe('after closing the app', () => {
  /** A change that got no answer before the app was closed, and a draft made while it waited. */
  async function closedWhileWaiting() {
    const device = phone();
    const first = setup({ device });
    const result = first.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const draft = structuredClone({ ...first.shown(), name: 'Lemon drizzle' });
    first.calls[0]!.fail(offline());
    await result;
    first.saver.stop();
    const again = setup({ device });
    await settle();
    return { device, draft, again };
  }

  it('shows the waiting change on top at once, and sends it', async () => {
    const { again } = await closedWhileWaiting();
    expect(again.shown().myPrice).toBe(48);
    expect(again.versions()).toEqual([1]);
  });

  it('keeps the other phone’s change when a draft made during the wait is saved', async () => {
    const { again, draft } = await closedWhileWaiting();
    again.calls[0]!.answer(theirs(2));
    await settle();
    expect(again.saver.problems()).toEqual(['Lemon cake']);
    void again.saver.cake(draft).then(() => {});
    await settle();
    expect(again.versions()).toEqual([1, 1]);
  });

  it('saves a draft made during the wait without a conflict when the change had arrived', async () => {
    const { again, draft, device } = await closedWhileWaiting();
    again.calls[0]!.answer(saved(2));
    await settle();
    again.saver.stop();
    // And once more, so that only what is stored counts.
    const third = setup({ device });
    await settle();
    const result = third.saver.cake(draft);
    await settle();
    expect(third.versions()).toEqual([2]);
    third.calls.at(-1)!.answer(saved(3));
    await expect(result).resolves.toEqual(saved(3));
  });

  it('is safe without the stored result: the old version, so at worst a conflict', async () => {
    const { again, draft, device } = await closedWhileWaiting();
    again.calls[0]!.answer(saved(2));
    await settle();
    again.saver.stop();
    device.finished.clear();
    const third = setup({ device });
    await settle();
    void third.saver.cake(draft).then(() => {});
    await settle();
    expect(third.versions()).toEqual([1]);
  });

  it('keeps her version as a draft and says so when it is refused', async () => {
    const { again, device } = await closedWhileWaiting();
    again.calls[0]!.fail(refusal());
    await settle();
    expect(again.saver.problems()).toEqual(['Lemon cake']);
    expect(device.drafts.all.get('lemon')!.cake).toMatchObject({ myPrice: 48, version: 1 });
    expect(again.shown().myPrice).toBe(40);
    again.saver.dismiss();
    expect(again.saver.problems()).toEqual([]);
  });

  it('keeps her version as a draft when the cake was changed elsewhere', async () => {
    const { again, device } = await closedWhileWaiting();
    again.calls[0]!.answer({ kind: 'changed-elsewhere', theirs: null });
    await settle();
    expect(device.drafts.all.get('lemon')!.cake).toMatchObject({ myPrice: 48 });
    expect(device.entries.size).toBe(0);
  });

  it('does not write over a newer draft', async () => {
    const { again, device, draft } = await closedWhileWaiting();
    await wait(5);
    await device.drafts.keep(draft);
    again.calls[0]!.fail(refusal());
    await settle();
    expect(device.drafts.all.get('lemon')!.cake.name).toBe('Lemon drizzle');
  });

  it('sends a new ingredient before the new cake that uses it', async () => {
    const device = phone();
    const first = setup({ device, limit: 30 });
    const butter = { ...flour, id: 'butter', legacyId: null, name: 'Butter' };
    const cake = { ...newCake('new', DEFAULT_SETTINGS), name: 'Pound cake', lines: [{ ingredientId: 'butter', amount: 1, unit: 'kg' as const }] };
    void first.saver.ingredient(butter);
    void first.saver.cake(cake);
    await wait(80);
    first.saver.stop();
    const again = setup({ device });
    await settle();
    expect(again.saver.view()!.ingredients.map((item) => item.name)).toEqual(['Butter', 'Flour']);
    expect(again.shown('new')).toMatchObject({ name: 'Pound cake', version: 0 });
    expect(again.calls.map((item) => item.name)).toEqual(['ingredient']);
    again.calls[0]!.answer();
    await settle();
    again.sent()[0]!.answer(saved(1));
    await settle();
    expect(device.entries.size).toBe(0);
    expect(again.saver.view()!.ingredients).toHaveLength(2);
  });

  it('keeps a stored cake it can’t send as a draft, and says so', async () => {
    const device = phone();
    device.broken.push({ id: 'bad', value: { change: { type: 'cake', cake: { id: 'c9', name: 'Half a cake' } } } });
    device.broken.push({ id: 'worse', value: 'nonsense' });
    const { saver } = setup({ device });
    await settle();
    expect(device.drafts.all.get('c9')!.cake.name).toBe('Half a cake');
    expect(saver.problems()).toEqual(['Half a cake', '']);
    expect(device.broken).toEqual([]);
  });
});

describe('waiting changes to one row', () => {
  /** Something ahead in the queue keeps the rest unsent. */
  async function behind() {
    const made = setup();
    void made.saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    await settle();
    return made;
  }

  it('become one, when the newer one was made from the older', async () => {
    const { saver, calls, shown, versions, device } = await behind();
    const first = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const second = saver.cake({ ...shown(), onMenu: true });
    await settle();
    expect(device.entries.size).toBe(2);
    calls[0]!.answer();
    await settle();
    expect(versions()).toEqual([1]);
    expect(calls.at(-1)!.args[0]).toMatchObject({ myPrice: 48, onMenu: true });
    calls.at(-1)!.answer(saved(2));
    await expect(first).resolves.toEqual(saved(2));
    await expect(second).resolves.toEqual(saved(2));
  });

  it('stay apart when the newer one does not contain the older, so neither is lost silently', async () => {
    const { saver, calls, versions, device } = await behind();
    void saver.cake({ ...lemon, myPrice: 48 });
    void saver.cake({ ...lemon, onMenu: true });
    await settle();
    expect(device.entries.size).toBe(3);
    calls[0]!.answer();
    await settle();
    calls.at(-1)!.answer(saved(2));
    await settle();
    expect(versions()).toEqual([1, 1]);
  });

  it('leave a copy of the replaced one with the old version', async () => {
    const { saver, calls, shown, versions } = await behind();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const copy = shown();
    void saver.cake({ ...shown(), onMenu: true });
    await settle();
    calls[0]!.answer();
    await settle();
    calls.at(-1)!.answer(saved(2));
    await settle();
    void saver.cake({ ...copy, name: 'From the old copy' });
    await settle();
    expect(versions()).toEqual([1, 1]);
  });

  it('replace an ingredient where it was, ahead of the cake that needs it', async () => {
    const { saver, calls } = await behind();
    const butter = { ...flour, id: 'butter', legacyId: null, name: 'Butter' };
    void saver.ingredient(butter);
    void saver.cake({ ...lemon, lines: [{ ingredientId: 'butter', amount: 1, unit: 'kg' }] });
    await settle();
    void saver.ingredient({ ...butter, price: 9 });
    await settle();
    calls[0]!.answer();
    await settle();
    expect(calls.at(-1)).toMatchObject({ name: 'ingredient', args: [{ price: 9 }] });
  });
});

describe('who hears about a failure', () => {
  it('is everyone, through the shared message, when the caller didn’t listen', async () => {
    const { saver, calls } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.fail(refusal());
    await settle();
    expect(saver.problems()).toEqual(['Lemon cake']);
  });

  it('includes a conflict nobody read', async () => {
    const { saver, calls, device } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.answer(theirs(2));
    await settle();
    expect(saver.problems()).toEqual(['Lemon cake']);
    expect(device.drafts.all.get('lemon')!.cake.myPrice).toBe(48);
  });

  it('is the shared message after the caller was told it is waiting', async () => {
    const { saver, calls } = setup();
    const result = saver.ingredient({ ...flour, price: 2 });
    await settle();
    calls[0]!.fail(offline());
    await expect(result).resolves.toEqual({ kind: 'waiting' });
    saver.kick();
    await settle();
    calls.at(-1)!.fail(refusal());
    await settle();
    expect(saver.problems()).toEqual(['Flour']);
  });

  it('refuses a new change while she may not save, and keeps nothing', async () => {
    const { saver, device, calls } = setup();
    saver.setAllowed(false);
    await expect(saver.cake({ ...lemon, myPrice: 48 })).rejects.toThrow();
    expect(device.entries.size).toBe(0);
    expect(calls).toEqual([]);
  });
});

describe('delete and Undo', () => {
  it('hides at once, and shows again when refused', async () => {
    const { saver, calls, cakes } = setup();
    const result = saver.remove('cakes', 'lemon');
    await settle();
    expect(cakes().map((cake) => cake.id)).toEqual(['carrot']);
    calls[0]!.fail(refusal());
    await expect(result).rejects.toThrow();
    expect(cakes().map((cake) => cake.id)).toEqual(['lemon', 'carrot']);
  });

  it('takes an edit made right after Undo, while the delete is still on its way', async () => {
    const { saver, calls, shown, cakes, versions } = setup();
    void saver.remove('cakes', 'lemon');
    await settle();
    const undone = saver.restore('cakes', 'lemon');
    await settle();
    expect(cakes().map((cake) => cake.id)).toEqual(['lemon', 'carrot']);
    expect(shown().version).toBe(1);
    void saver.cake({ ...shown(), myPrice: 50 });
    await settle();
    calls.at(-1)!.answer(); // remove
    await settle();
    calls.at(-1)!.answer(); // restore
    await settle();
    expect(calls.at(-1)!.name).toBe('load');
    expect(versions()).toEqual([]);
    calls.at(-1)!.answer({ ...stored(), cakes: [{ ...lemon, version: 3 }, carrot] });
    await expect(undone).resolves.toEqual({ kind: 'saved' });
    await settle();
    expect(versions()).toEqual([3]);
  });
});

describe('her version over theirs', () => {
  it('saves it over the changed cake', async () => {
    const { saver, calls, versions } = setup();
    const result = saver.keepMine({ ...lemon, myPrice: 48, after: 'gone' }, { ...lemon, version: 7 });
    await settle();
    expect(versions()).toEqual([7]);
    calls[0]!.answer(saved(8));
    await expect(result).resolves.toEqual(saved(8));
  });

  const gone = () => ({ ...stored(), cakes: [carrot] });
  const back = (version: number, fields: Partial<Cake> = {}) => ({ ...stored(), cakes: [{ ...lemon, ...fields, version }, carrot] });

  /** Answers the calls up to and including the restore, as for a cake deleted elsewhere. */
  async function revive({ calls, last }: ReturnType<typeof setup>) {
    await settle();
    expect(calls[0]!.name).toBe('load');
    last().answer(gone());
    await settle();
    expect(last()).toMatchObject({ name: 'restore', args: ['cakes', 'lemon'] });
    last().answer();
    await settle();
    last().answer(back(3));
    await settle();
  }

  it('brings back a cake deleted elsewhere and saves hers', async () => {
    const made = setup();
    const result = made.saver.keepMine({ ...lemon, myPrice: 48 }, null);
    await settle();
    expect(made.shown().myPrice).toBe(48);
    await revive(made);
    expect(made.versions()).toEqual([3]);
    made.last().answer(saved(4));
    await expect(result).resolves.toEqual(saved(4));
  });

  it('does not overwrite what the other phone did after it was brought back', async () => {
    const made = setup();
    void made.saver.keepMine({ ...lemon, myPrice: 48 }, null).then(() => {});
    await revive(made);
    made.last().fail(offline());
    await settle();
    made.saver.kick();
    await settle();
    // No new look at the cake: the version it was brought back with still counts.
    expect(made.versions()).toEqual([3, 3]);
  });

  it('asks again when someone else brought it back first', async () => {
    const made = setup();
    void made.saver.keepMine({ ...lemon, myPrice: 48 }, null).then(() => {});
    await settle();
    made.last().answer(back(5, { myPrice: 60 }));
    await settle();
    expect(made.sent('restore')).toEqual([]);
    expect(made.versions()).toEqual([1]);
  });
});

describe('whose changes', () => {
  it('sends nothing as someone else, and keeps it', async () => {
    const { saver, calls, device } = setup({ owner: async () => false });
    await expect(saver.cake({ ...lemon, myPrice: 48 })).resolves.toEqual({ kind: 'waiting' });
    expect(calls).toEqual([]);
    expect(device.entries.size).toBe(1);
  });

  it('does not trust an answer when the account changed during the request', async () => {
    let hers = true;
    const { saver, calls, device } = setup({ owner: async () => hers });
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    hers = false;
    calls[0]!.fail(refusal());
    await expect(result).resolves.toEqual({ kind: 'waiting' });
    expect(device.entries.size).toBe(1);
    expect(saver.problems()).toEqual([]);
  });

  it('sends nothing more once stopped', async () => {
    const { saver, calls, device } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    void saver.settings(DEFAULT_SETTINGS);
    await settle();
    saver.stop();
    calls[0]!.answer(saved(2));
    await settle();
    expect(calls).toHaveLength(1);
    expect(device.entries.size).toBe(2);
    await saver.discard();
    expect(device.entries.size).toBe(0);
  });

  it('waits while it may not send', async () => {
    const { saver, calls } = setup();
    saver.setSending(false, true);
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    expect(calls).toEqual([]);
    expect(saver.state().kind).toBe('waiting');
    saver.setSending(true);
    await settle();
    expect(calls).toHaveLength(1);
  });
});

describe('the edges', () => {
  it('has started without waiting for a request that hangs', async () => {
    const { saver, calls } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.fail(offline());
    await settle();
    // Nothing is being sent now, so this call starts the next try, which hangs.
    const late = wait(200).then(() => 'late');
    await expect(Promise.race([saver.start().then(() => 'started'), late])).resolves.toBe('started');
    expect(calls).toHaveLength(2);
  });

  it('writes nothing back after signing out', async () => {
    const { saver, calls, device } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    calls[0]!.fail(refusal());
    await saver.discard();
    await settle();
    expect(device.entries.size).toBe(0);
    expect(device.drafts.all.size).toBe(0);
  });

  it('keeps the older entry when the newer one can’t be written', async () => {
    const device = phone();
    const put = device.outbox.put;
    let full = false;
    device.outbox.put = async (entry) => (full ? false : put(entry));
    const { saver, shown } = setup({ device });
    void saver.settings(DEFAULT_SETTINGS);
    await settle();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    full = true;
    void saver.cake({ ...shown(), myPrice: 49 });
    await settle();
    expect([...device.entries.values()].map((entry) => entry.name)).toEqual(['Settings', 'Lemon cake']);
  });

  it('does not take over the other phone’s edit when Undo is sent again', async () => {
    const { saver, calls, shown, versions } = setup();
    void saver.remove('cakes', 'lemon');
    await settle();
    calls.at(-1)!.answer();
    await settle();
    void saver.restore('cakes', 'lemon');
    await settle();
    calls.at(-1)!.fail(offline());
    await settle();
    void saver.cake({ ...shown(), myPrice: 50 });
    await settle();
    calls.at(-1)!.answer(); // restore, again
    await settle();
    // The other phone changed it in between.
    calls.at(-1)!.answer({ ...stored(), cakes: [{ ...lemon, version: 6, myPrice: 60 }, carrot] });
    await settle();
    expect(versions()).toEqual([1]);
  });

  it('never puts the mark of a change into the confirmed copy', async () => {
    const { saver, queryClient, calls } = setup();
    void saver.remove('cakes', 'lemon');
    await settle();
    calls.at(-1)!.answer();
    await settle();
    void saver.restore('cakes', 'lemon');
    await settle();
    calls.at(-1)!.answer();
    await settle();
    // Not found on reading back.
    calls.at(-1)!.answer({ ...stored(), cakes: [carrot] });
    await settle();
    const confirmed = queryClient.getQueryData<Workspace>(KEY)!.cakes;
    expect(confirmed.every((cake) => !('after' in cake))).toBe(true);
  });
});

describe('when the phone refuses storage', () => {
  it('still shows and sends, and says it isn’t kept', async () => {
    const { saver, calls, shown } = setup({ device: phone({ refusing: true }) });
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    expect(shown().myPrice).toBe(48);
    expect(calls).toHaveLength(1);
    expect(saver.state()).toMatchObject({ kind: 'saving', kept: false });
  });
});

describe('a refetch', () => {
  it('never brings the old value back', async () => {
    const { saver, queryClient, calls, shown } = setup();
    let answer!: (value: Workspace) => void;
    const refetch = () => queryClient.fetchQuery({
      queryKey: KEY, staleTime: 0, queryFn: () => new Promise<Workspace>((resolve) => { answer = resolve; }),
    }).catch(() => {});
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    void refetch();
    answer(stored());
    await settle();
    expect(shown().myPrice).toBe(48);
    void refetch();
    calls[0]!.answer(saved(2));
    await result;
    answer(stored());
    await settle();
    expect(shown().myPrice).toBe(48);
  });
});

describe('explain', () => {
  it('tells a refusal from a lost connection', () => {
    expect(explain(refusal())).toBe('Couldn’t save. Nothing was changed.');
    expect(explain({ code: '', message: 'TypeError: Failed to fetch' })).toBe('Not saved yet. Check your connection and try again.');
    expect(explain(null)).toBe('Not saved yet. Check your connection and try again.');
  });
});
