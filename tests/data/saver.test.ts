import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { Result } from '../../src/data/changes';
import type { Change } from '../../src/data/layers';
import { explain, type SaveOutcome, type SaveProblem } from '../../src/data/reports';
import { createSaver } from '../../src/data/saver';
import type { Workspace } from '../../src/data/workspace';
import { newCake, sameCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient, type Settings, type ShownCake } from '../../src/domain/types';
import { phone } from './phone';

const KEY = ['workspace', 'her'];

const flour: Ingredient = {
  id: 'flour', legacyId: 'f', name: 'Flour', price: 0.89, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
};
const lemon: Cake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon cake', version: 1, myPrice: 40 };
const carrot: Cake = { ...newCake('carrot', DEFAULT_SETTINGS), name: 'Carrot cake', version: 1 };
const stored = (): Workspace => ({ settings: DEFAULT_SETTINGS, ingredients: [flour], cakes: [lemon, carrot] });

type Call = {
  change: Change; late: boolean; signal: AbortSignal; answer(result?: Result): void; fail(problem: unknown): void;
};
const offline = () => new TypeError('Failed to fetch');
const refusal = () => Object.assign(new Error('check'), { code: '23514' });
const saved = (version?: number): Result => ({ kind: 'saved', version });
const theirs = (version: number, myPrice = 55): Result => ({ kind: 'changed-elsewhere', theirs: { ...lemon, version, myPrice } });

/** Nothing here waits for a clock: everything the saver does by itself is done after this. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

/** Every request waits until the test answers it. */
function setup({ device = phone(), limit = 60_000, owner = async () => true } = {}) {
  const calls: Call[] = [];
  const queryClient = new QueryClient();
  queryClient.setQueryData(KEY, stored());
  const saver = createSaver(queryClient, KEY, (change, late, signal) => new Promise((resolve, reject) => {
    calls.push({ change, late, signal, answer: (result = saved()) => resolve(result), fail: reject });
  }), { outbox: device.outbox, drafts: device.drafts, owner, limit });
  saver.setAllowed(true);
  saver.setSending(true);
  void saver.start();
  const shown = (id = 'lemon') => saver.view()!.cakes.find((cake) => cake.id === id)!;
  const cakes = () => saver.view()!.cakes.map((cake) => cake.id);
  const last = () => calls.at(-1)!;
  /** What was asked of the database, in order. */
  const sent = () => calls.map((call) => call.change.type);
  /** The version each cake was sent with. */
  const versions = () => calls.flatMap(({ change }) => (change.type === 'cake' ? [change.cake.version] : []));
  /** Answers the newest request, and lets the saver go on. */
  const answer = async (result?: Result) => { last().answer(result); await settle(); };
  const fail = async (problem: unknown) => { last().fail(problem); await settle(); };
  const texts = () => saver.reports().map((report) => report.text);
  return { saver, queryClient, calls, shown, cakes, last, sent, versions, answer, fail, texts, device };
}

const LEMON_FAILED = 'Couldn’t save your change to Lemon cake.';

describe('a change', () => {
  it('is on screen in the same moment, and sent once it is on the phone', async () => {
    const { saver, calls, shown, device } = setup();
    await settle();
    let written!: () => void;
    const { put } = device.outbox;
    device.outbox.put = async (entry) => {
      await new Promise<void>((resolve) => { written = resolve; });
      return put(entry);
    };
    const untouched = shown('carrot');
    const result = saver.cake({ ...lemon, myPrice: 48 });
    expect(shown().myPrice).toBe(48);
    expect(shown('carrot')).toBe(untouched);
    expect(saver.state()).toMatchObject({ kind: 'saving', names: ['Lemon cake'], kept: true });
    await settle();
    expect(calls).toHaveLength(0);
    written();
    await settle();
    expect([...device.entries.values()]).toMatchObject([{ name: 'Lemon cake' }]);
    calls[0]!.answer(saved(2));
    await expect(result).resolves.toEqual({ kind: 'saved', cake: { ...lemon, myPrice: 48, version: 2 } });
    expect(shown()).toEqual({ ...lemon, myPrice: 48, version: 2 });
    expect(device.entries.size).toBe(0);
    expect(saver.state()).toMatchObject({ kind: 'idle', names: [] });
  });

  it('shows the version it started from and carries the id of the change, never a guess', async () => {
    const { saver, shown, device, calls } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    expect(shown()).toMatchObject({ version: 1, after: [...device.entries.keys()][0] });
    expect(sameCake(shown(), { ...lemon, myPrice: 48 })).toBe(true);
    expect((calls[0]!.change as { cake: Cake }).cake).not.toHaveProperty('after');
  });

  it('stays, and is sent again, when there is no clear answer', async () => {
    const { saver, shown, device, versions, answer, fail } = setup();
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await fail(offline());
    // With its mark, so that an editor can go on from it.
    await expect(result).resolves.toEqual({ kind: 'waiting', cake: shown() });
    expect(shown()).toMatchObject({ myPrice: 48, version: 1, after: expect.any(String) });
    expect(device.entries.size).toBe(1);
    expect(saver.state().kind).toBe('waiting');
    void saver.kick();
    await settle();
    expect(versions()).toEqual([1, 1]);
    await answer(saved(2));
    expect(shown()).toMatchObject({ myPrice: 48, version: 2 });
    expect(saver.state().kind).toBe('idle');
  });

  it('that hangs is cancelled at the limit, and its late answer changes nothing', async () => {
    const { saver, calls, shown, texts } = setup({ limit: 30 });
    const first = saver.cake({ ...lemon, myPrice: 48 });
    const second = saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    await expect(first).resolves.toMatchObject({ kind: 'waiting' });
    await expect(second).resolves.toMatchObject({ kind: 'waiting' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal.aborted).toBe(true);
    calls[0]!.fail(refusal());
    await settle();
    expect(shown().myPrice).toBe(48);
    expect(texts()).toEqual([]);
  });

  it('can be tried again by its caller at once', async () => {
    const { saver, calls, last } = setup();
    const again = saver.cake({ ...lemon, myPrice: 48 }).then(() => saver.kick());
    await settle();
    last().fail(offline());
    await again;
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('is told as waiting when the connection goes before it was sent', async () => {
    const { saver, calls } = setup();
    const result = saver.cake({ ...lemon, myPrice: 48 });
    saver.setSending(false, true);
    await expect(result).resolves.toMatchObject({ kind: 'waiting' });
    expect(calls).toEqual([]);
  });

  it('is told to a new caller only after the ones before it were tried again', async () => {
    const { saver, sent, fail } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await fail(offline());
    void saver.settings(DEFAULT_SETTINGS);
    await settle();
    expect(sent()).toEqual(['cake', 'cake']);
  });
});

describe('two quick changes to one cake', () => {
  it('build on each other when made in the same moment', async () => {
    const { saver, shown, versions, answer, last } = setup();
    const price = saver.cake({ ...shown(), myPrice: 48 });
    const menu = saver.cake({ ...shown(), onMenu: true });
    expect(shown()).toMatchObject({ myPrice: 48, onMenu: true });
    await settle();
    await answer(saved(2));
    expect(versions()).toEqual([1, 2]);
    expect(last().change).toMatchObject({ cake: { myPrice: 48, onMenu: true } });
    await answer(saved(3));
    await expect(price).resolves.toMatchObject({ kind: 'saved', cake: { version: 2 } });
    await expect(menu).resolves.toMatchObject({ kind: 'saved', cake: { version: 3 } });
    expect(shown()).toMatchObject({ myPrice: 48, onMenu: true, version: 3 });
  });

  it('are each sent, in order, also while something ahead is waiting', async () => {
    const { saver, shown, sent, versions, answer, device } = setup();
    void saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    void saver.cake({ ...shown(), myPrice: 48 });
    void saver.cake({ ...shown(), onMenu: true });
    await settle();
    expect(device.entries.size).toBe(3);
    await answer();
    await answer(saved(2));
    await answer(saved(3));
    expect(sent()).toEqual(['settings', 'cake', 'cake']);
    expect(versions()).toEqual([1, 2]);
  });

  it('do so when the first reply was lost', async () => {
    const { saver, shown, versions, answer, fail } = setup();
    void saver.cake({ ...shown(), myPrice: 48 });
    await settle();
    await fail(offline());
    const second = saver.cake({ ...shown(), onMenu: true });
    await settle();
    // The first again, and the database recognises it as arrived.
    expect(versions()).toEqual([1, 1]);
    await answer(saved(2));
    expect(versions()).toEqual([1, 1, 2]);
    await answer(saved(3));
    await expect(second).resolves.toMatchObject({ kind: 'saved', cake: { version: 3 } });
  });

  it('go on from the cake that `saved` and `waiting` return', async () => {
    const { saver, versions, answer, fail } = setup();
    const first = saver.cake({ ...lemon, name: 'One' });
    await settle();
    await fail(offline());
    const editor = (await first as Extract<SaveOutcome, { kind: 'waiting' }>).cake!;
    const second = saver.cake({ ...editor, name: 'Two' });
    await settle();
    await answer(saved(2));
    await answer(saved(3));
    const after = (await second as Extract<SaveOutcome, { kind: 'saved' }>).cake!;
    void saver.cake({ ...after, name: 'Three' });
    await settle();
    expect(versions()).toEqual([1, 1, 2, 3]);
  });
});

describe('versions', () => {
  it('takes a copy opened during a slow save, saved after it arrived', async () => {
    const { saver, shown, versions, answer } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const copy = shown();
    await answer(saved(2));
    void saver.cake({ ...copy, name: 'Lemon drizzle' });
    await settle();
    expect(versions()).toEqual([1, 2]);
  });

  it('never overwrites the other phone with a copy opened during the wait', async () => {
    const { saver, shown, versions, answer } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const copy = shown();
    // Someone else saved first and got version 2.
    await answer(theirs(2));
    const result = saver.cake({ ...copy, name: 'Lemon drizzle' });
    await settle();
    expect(versions()).toEqual([1, 1]);
    await answer(theirs(2));
    await expect(result).resolves.toMatchObject({ kind: 'changed-elsewhere', theirs: { myPrice: 55 }, mine: { name: 'Lemon drizzle' } });
    expect(shown()).toMatchObject({ myPrice: 55, name: 'Lemon cake' });
  });
});

describe('a change that failed', () => {
  it('goes back, and is a draft before it leaves the list of what must be sent', async () => {
    const { saver, shown, device, texts, fail, calls } = setup();
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    device.steps.length = 0;
    await fail(refusal());
    await expect(result).resolves.toMatchObject({ kind: 'refused', message: 'Couldn’t save. Nothing was changed.' });
    expect(shown()).toEqual(lemon);
    expect(device.steps).toEqual(['draft', 'failed']);
    expect(device.kept()).toMatchObject([{ myPrice: 48, version: 1 }]);
    expect(texts()).toEqual([LEMON_FAILED]);
    expect(saver.reports()[0]).toMatchObject({ draftOf: 'lemon', keepOpen: false });
    void saver.kick();
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('is sent again if the app closes before the draft is there', async () => {
    const device = phone();
    const first = setup({ device });
    void first.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    device.drafts.keep = () => new Promise(() => {}); // closed at this point
    await first.fail(refusal());
    first.saver.stop();
    device.closeTab();
    const again = setup({ device });
    await settle();
    expect(again.shown().myPrice).toBe(48);
    expect(again.versions()).toEqual([1]);
  });

  it('is reported to her although the caller only waited for it', async () => {
    const { saver, texts, answer } = setup();
    const screen = (async () => { await saver.cake({ ...lemon, myPrice: 48 }); })();
    await settle();
    await answer(theirs(2));
    await screen;
    expect(texts()).toEqual([LEMON_FAILED]);
  });

  it('stays reported after a restart, until she closes the message', async () => {
    const device = phone();
    const first = setup({ device });
    void first.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await first.fail(refusal());
    first.saver.stop();
    const again = setup({ device });
    await settle();
    expect(again.calls).toEqual([]);
    expect(again.shown().myPrice).toBe(40);
    expect(again.texts()).toEqual([LEMON_FAILED]);
    await again.saver.dismiss(again.saver.reports()[0]!.id);
    expect(again.texts()).toEqual([]);
    expect(device.entries.size).toBe(0);
    // Closing the message doesn't throw her version away.
    expect(device.kept()).toHaveLength(1);
  });

  it('keeps every draft that another one doesn’t contain', async () => {
    const { saver, device, fail } = setup();
    await device.drafts.keep({ ...lemon, name: 'From the editor' }, 'edit', '2026-12-22T10:00:00.000Z');
    void saver.cake({ ...lemon, myPrice: 48 });
    void saver.cake({ ...lemon, description: 'Second' });
    await settle();
    await fail(refusal());
    await fail(refusal());
    expect(device.kept()).toMatchObject([{ name: 'From the editor' }, { myPrice: 48 }, { description: 'Second' }]);
  });

  it('gives way to the last of a chain, which contains it', async () => {
    const { saver, shown, device, answer, texts } = setup();
    void saver.cake({ ...shown(), myPrice: 48 });
    void saver.cake({ ...shown(), onMenu: true });
    await settle();
    await answer(theirs(2));
    expect(device.kept()).toMatchObject([{ myPrice: 48, onMenu: false }]);
    await answer(theirs(2));
    expect(device.kept()).toMatchObject([{ myPrice: 48, onMenu: true }]);
    expect(texts()).toEqual([LEMON_FAILED]);
    expect(device.entries.size).toBe(1);
  });

  it('carries the time she made it, not the time it failed', async () => {
    const device = phone();
    const first = setup({ device });
    void first.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    first.saver.stop();
    const [entry] = [...device.entries.values()];
    device.entries.set(entry!.id, { ...entry!, at: '2026-12-20T10:00:00.000Z' });
    const again = setup({ device });
    await settle();
    await again.fail(refusal());
    expect([...device.keptDrafts.values()]).toMatchObject([{ changedAt: '2026-12-20T10:00:00.000Z', source: entry!.id }]);
  });

  it('goes, with its draft, once she has saved the same thing again', async () => {
    const { saver, device, texts, answer, fail } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await fail(refusal());
    await device.drafts.keep({ ...lemon, myPrice: 48 }, 'edit', '2026-12-22T10:00:00.000Z');
    await device.drafts.keep({ ...lemon, myPrice: 50 }, 'other', '2026-12-22T10:00:00.000Z');
    // Typed anew, not made from the failed one.
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await answer(saved(2));
    expect(texts()).toEqual([]);
    expect(device.entries.size).toBe(0);
    expect(device.kept()).toMatchObject([{ myPrice: 50 }]);
  });

  it('stays while a later change to the cake waits: it may be what she wants now', async () => {
    const { saver, device, texts, answer, shown } = setup();
    void saver.cake({ ...shown(), myPrice: 48 });
    void saver.cake({ ...shown(), myPrice: 50 });
    await settle();
    // Back to 48: once still being typed, and once refused because the signal went.
    await device.drafts.keep({ ...shown(), myPrice: 48 }, 'edit', '2026-12-22T10:00:00.000Z');
    saver.setAllowed(false);
    await saver.cake({ ...shown(), myPrice: 48 });
    saver.setAllowed(true);
    expect(texts()).toEqual([LEMON_FAILED]);
    await answer(saved(2));
    await answer(saved(3));
    expect(shown()).toMatchObject({ myPrice: 50, version: 3 });
    expect(device.kept()).toMatchObject([{ myPrice: 48 }, { myPrice: 48 }]);
    expect(texts()).toEqual([LEMON_FAILED]);
  });

  it('leaves what she types while the old draft is being dropped', async () => {
    const { saver, device, answer } = setup();
    await device.drafts.keep({ ...lemon, myPrice: 48 }, 'edit', '2026-12-22T10:00:00.000Z');
    const { dropIfSame } = device.drafts;
    device.drafts.dropIfSame = async (cakeId, cake) => {
      const dropped = await dropIfSame(cakeId, cake);
      await device.drafts.keep({ ...lemon, myPrice: 49 }, 'edit', '2026-12-22T10:00:01.000Z');
      return dropped;
    };
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await answer(saved(2));
    expect(device.kept()).toMatchObject([{ myPrice: 49 }]);
  });

  it('has its draft cleared once something made from it is saved', async () => {
    const { saver, device, texts, answer, fail } = setup();
    void saver.cake({ ...lemon, myPrice: -1 });
    await settle();
    await fail(refusal());
    const [draft] = device.kept();
    void saver.cake({ ...draft!, myPrice: 48 });
    await settle();
    await answer(saved(2));
    expect(device.kept()).toEqual([]);
    expect(texts()).toEqual([]);
    expect(device.entries.size).toBe(0);
  });

  it('stays on the phone, unsent, while no draft can be stored', async () => {
    const { saver, device, calls, fail } = setup();
    device.refuses.drafts = true;
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await fail(refusal());
    expect([...device.entries.values()]).toMatchObject([{ failed: { kind: 'refused', draft: false } }]);
    expect(saver.reports()).toEqual([{ id: expect.any(String), what: 'cake', about: 'lemon', text: LEMON_FAILED, keepOpen: true }]);
    expect(saver.unsaved()).toEqual(['Lemon cake']);
    device.refuses.drafts = false;
    await saver.kick();
    expect(device.kept()).toMatchObject([{ myPrice: 48 }]);
    expect(saver.reports()).toMatchObject([{ keepOpen: false, draftOf: 'lemon' }]);
    expect(calls).toHaveLength(1);
  });

  it('does not come back when she closes the message while its draft is being stored', async () => {
    const { saver, device, fail } = setup();
    device.refuses.drafts = true;
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await fail(refusal());
    let done!: (kept: boolean) => void;
    device.drafts.keep = () => new Promise((resolve) => { done = resolve; });
    const kicked = saver.kick();
    await saver.dismiss(saver.reports()[0]!.id);
    done(true);
    await kicked;
    expect(device.entries.size).toBe(0);
  });

  it('is refused at once, and kept as a draft, while she may not save', async () => {
    const { saver, device, calls, texts, shown } = setup();
    saver.setAllowed(false);
    await expect(saver.cake({ ...lemon, myPrice: 48 })).resolves
      .toMatchObject({ kind: 'refused', message: 'Couldn’t save. Nothing was changed.' });
    expect(shown().myPrice).toBe(40);
    expect(device.kept()).toMatchObject([{ myPrice: 48 }]);
    expect(texts()).toEqual([LEMON_FAILED]);
    expect(calls).toEqual([]);
  });
});

describe('a screen that takes the problem itself', () => {
  const screen = {};

  it('is told, and the shell stays quiet', async () => {
    const { saver, texts, answer, device } = setup();
    saver.enter(screen);
    const taken: SaveProblem[] = [];
    const result = saver.cake({ ...lemon, myPrice: 48 }, { screen, onProblem: (problem) => { taken.push(problem); } });
    await settle();
    await answer(theirs(2));
    expect(taken).toMatchObject([{ kind: 'changed-elsewhere', mine: { myPrice: 48 }, theirs: { myPrice: 55 } }]);
    expect(await result).toEqual(taken[0]);
    expect(texts()).toEqual([]);
    expect(device.kept()).toMatchObject([{ myPrice: 48 }]);
  });

  it('gives it back to the shell when she leaves the screen, or closes the app, without an answer', async () => {
    const device = phone();
    const { saver, texts, answer } = setup({ device });
    saver.enter(screen);
    void saver.cake({ ...lemon, myPrice: 48 }, { screen, onProblem: () => {} });
    await settle();
    await answer(theirs(2));
    expect(texts()).toEqual([]);
    expect(saver.unsaved()).toEqual(['Lemon cake']);
    const again = setup({ device });
    await settle();
    expect(again.texts()).toEqual([LEMON_FAILED]);
    saver.leave(screen);
    expect(texts()).toEqual([LEMON_FAILED]);
  });

  it('is done with it once she kept hers, or gave it up', async () => {
    const { saver, answer, device, calls } = setup();
    saver.enter(screen);
    const conflict = async () => {
      const result = saver.cake({ ...lemon, myPrice: 48 }, { screen, onProblem: () => {} });
      await settle();
      await answer(theirs(2));
      return await result as Extract<SaveProblem, { kind: 'changed-elsewhere' }>;
    };
    await saver.giveUp((await conflict()).mine);
    expect(device.entries.size).toBe(0);
    expect(device.kept()).toEqual([]);

    const { mine, theirs: other } = await conflict();
    saver.setSending(false);
    await saver.keepMine(mine, other);
    // Answered, although it can't be sent yet: a restart must not ask again.
    expect([...device.entries.values()]).toMatchObject([{ failed: undefined, change: { cake: { myPrice: 48, version: 2 } } }]);
    // And giving up never touches what is on its way.
    await saver.giveUp({ ...mine, after: [...device.entries.keys()][0]! });
    expect(device.entries.size).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it('is also told when the change was waiting first', async () => {
    const { saver, texts, fail } = setup();
    const take = vi.fn();
    saver.enter(screen);
    const result = saver.cake({ ...lemon, myPrice: 48 }, { screen, onProblem: take });
    await settle();
    await fail(offline());
    await expect(result).resolves.toMatchObject({ kind: 'waiting' });
    void saver.kick();
    await settle();
    await fail(refusal());
    expect(take).toHaveBeenCalledOnce();
    expect(texts()).toEqual([]);
  });

  it.each([
    ['is gone', false, () => {}],
    ['breaks', true, () => { throw new Error('a bug'); }],
  ])('leaves it to the shell when it %s', async (_what, there, onProblem) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { saver, texts, fail } = setup();
    if (there) saver.enter(screen);
    void saver.cake({ ...lemon, myPrice: 48 }, { screen, onProblem });
    await settle();
    await fail(refusal());
    expect(texts()).toEqual([LEMON_FAILED]);
    log.mockRestore();
  });
});

describe('after closing the app', () => {
  /** A change that got no answer before the app was closed, and a draft made while it waited. */
  async function closedWhileWaiting() {
    const device = phone();
    const first = setup({ device });
    void first.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const draft = structuredClone({ ...first.shown(), name: 'Lemon drizzle' });
    await first.fail(offline());
    first.saver.stop();
    const again = setup({ device });
    await settle();
    return { device, draft, again };
  }

  it('sends what she does after the start last, also when the phone’s clock went back', async () => {
    const device = phone();
    const first = setup({ device });
    void first.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    first.saver.stop();
    const [entry] = [...device.entries.values()];
    device.entries.set(entry!.id, { ...entry!, order: Date.now() + 1e9 });
    const again = setup({ device });
    // Before the older one has been read.
    void again.saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    await settle();
    await again.answer(saved(2));
    expect(again.sent()).toEqual(['cake', 'settings']);
    expect([...device.entries.values()].every(({ order }) => order > Date.now() + 1e8)).toBe(true);
  });

  it('shows the waiting change on top at once, and sends it', async () => {
    const { again } = await closedWhileWaiting();
    expect(again.shown().myPrice).toBe(48);
    expect(again.versions()).toEqual([1]);
  });

  it('keeps the other phone’s change when a draft made during the wait is saved', async () => {
    const { again, draft } = await closedWhileWaiting();
    await again.answer(theirs(2));
    expect(again.texts()).toEqual([LEMON_FAILED]);
    void again.saver.cake(draft);
    await settle();
    expect(again.versions()).toEqual([1, 1]);
  });

  it('saves a draft made during the wait without a conflict when the change had arrived', async () => {
    const { again, draft, device } = await closedWhileWaiting();
    await again.answer(saved(2));
    again.saver.stop();
    // And once more, so that only what is stored counts.
    const third = setup({ device });
    await settle();
    void third.saver.cake(draft);
    await settle();
    expect(third.versions()).toEqual([2]);
  });

  it('is safe without the stored result: the old version, so at worst a conflict', async () => {
    const { again, draft, device } = await closedWhileWaiting();
    await again.answer(saved(2));
    again.saver.stop();
    device.finished.clear();
    const third = setup({ device });
    await settle();
    void third.saver.cake(draft);
    await settle();
    expect(third.versions()).toEqual([1]);
  });

  it('sends a new ingredient before the new cake that uses it', async () => {
    const device = phone();
    const first = setup({ device });
    const butter = { ...flour, id: 'butter', legacyId: null, name: 'Butter' };
    void first.saver.ingredient(butter);
    void first.saver.cake({ ...newCake('new', DEFAULT_SETTINGS), name: 'Pound cake', lines: [{ ingredientId: 'butter', amount: 1, unit: 'kg' }] });
    await settle();
    first.saver.stop();
    const again = setup({ device });
    await settle();
    expect(again.saver.view()!.ingredients.map((item) => item.name)).toEqual(['Butter', 'Flour']);
    expect(again.shown('new')).toMatchObject({ name: 'Pound cake', version: 0 });
    await again.answer();
    await again.answer(saved(1));
    expect(again.sent()).toEqual(['ingredient', 'cake']);
    expect(device.entries.size).toBe(0);
  });

  it('keeps the cake of a damaged entry as a draft, and says so until she closes it', async () => {
    const device = phone();
    device.broken.push({ id: 'bad', name: 'Lemon cake', cake: { ...lemon, myPrice: 48 } });
    device.broken.push({ id: 'worse' });
    const { saver, texts } = setup({ device });
    await settle();
    expect(device.kept()).toMatchObject([{ myPrice: 48, after: 'bad' }]);
    expect(texts()).toEqual([LEMON_FAILED, 'Couldn’t save a change you made.']);
    await saver.dismiss('bad');
    await saver.dismiss('worse');
    expect(texts()).toEqual([]);
    expect(device.broken).toEqual([]);
  });
});

it('a damaged entry goes when something made from its draft is saved', async () => {
  const device = phone();
  device.broken.push({ id: 'bad', name: 'Lemon cake', cake: { ...lemon, myPrice: 48 } });
  const { saver, answer, texts } = setup({ device });
  await settle();
  void saver.cake({ ...device.kept()[0]!, description: 'More' });
  await settle();
  await answer(saved(2));
  expect(device.broken).toEqual([]);
  expect(device.kept()).toEqual([]);
  expect(texts()).toEqual([]);
});

describe('an outbox that can’t be read', () => {
  it('is said and counted, tried again, and then sent', async () => {
    const device = phone();
    const first = setup({ device });
    void first.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    first.saver.stop();
    device.refuses.reading = true;
    const { saver, shown, versions } = setup({ device });
    await settle();
    expect(saver.state()).toMatchObject({ kind: 'idle', unreadable: true });
    expect(saver.unsaved()).toEqual(['something this phone couldn’t read']);
    device.refuses.reading = false;
    await saver.kick();
    await settle();
    expect(saver.state()).toMatchObject({ kind: 'saving', unreadable: false });
    expect(shown().myPrice).toBe(48);
    expect(versions()).toEqual([1]);
  });

  it('does not stop new changes', async () => {
    const device = phone();
    device.refuses.reading = true;
    const { saver, versions } = setup({ device });
    await settle();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    expect(versions()).toEqual([1]);
  });
});

describe('ingredients and settings', () => {
  it('go out as a plain write the first time, and with what she started from later', async () => {
    const { saver, calls, fail } = setup();
    void saver.ingredient({ ...flour, price: 0.99 });
    void saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    await settle();
    expect(calls[0]).toMatchObject({ late: false, change: { from: flour } });
    await fail(offline());
    void saver.kick();
    await settle();
    expect(calls[1]).toMatchObject({ late: true, change: { from: flour } });
    calls[1]!.answer();
    await settle();
    // It was never sent before, but it had to wait too.
    expect(calls[2]).toMatchObject({ late: true, change: { type: 'settings', from: DEFAULT_SETTINGS } });
  });

  it('count as late after a restart, and when held back by the connection', async () => {
    const device = phone();
    const first = setup({ device });
    void first.saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    void first.saver.ingredient({ ...flour, price: 0.99 });
    first.saver.setSending(false, true);
    expect(first.saver.state().kind).toBe('waiting');
    await settle();
    first.saver.setSending(true);
    await settle();
    expect(first.calls).toMatchObject([{ late: true }]);
    first.saver.stop();
    const again = setup({ device });
    await settle();
    expect(again.calls).toMatchObject([{ late: true }]);
  });

  it('replace an unsent change where it was, keeping the value it started from', async () => {
    const { saver, answer, last, sent, device } = setup();
    void saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    const first = saver.ingredient({ ...flour, price: 2 });
    void saver.cake({ ...lemon, lines: [{ ingredientId: 'flour', amount: 1, unit: 'kg' }] });
    const second = saver.ingredient({ ...flour, price: 9 });
    await settle();
    expect(device.entries.size).toBe(3);
    await answer();
    expect(last().change).toMatchObject({ type: 'ingredient', item: { price: 9 }, from: { price: 0.89 } });
    await answer();
    await expect(first).resolves.toEqual({ kind: 'saved', cake: undefined });
    await expect(second).resolves.toEqual({ kind: 'saved', cake: undefined });
    expect(sent()).toEqual(['settings', 'ingredient', 'cake']);
  });

  it('do not replace one that may have arrived', async () => {
    const { saver, fail, answer, last, calls } = setup();
    void saver.ingredient({ ...flour, price: 2 });
    await settle();
    await fail(offline());
    void saver.ingredient({ ...flour, price: 3 });
    await settle();
    expect(last().change).toMatchObject({ item: { price: 2 }, from: { price: 0.89 } });
    await answer();
    expect(last()).toMatchObject({ late: true, change: { item: { price: 3 }, from: { price: 2 } } });
    expect(calls).toHaveLength(3);
  });

  it('start from the last stored value when the one before was refused', async () => {
    const { saver, fail, last } = setup();
    void saver.ingredient({ ...flour, price: -1 });
    await settle();
    await fail(offline());
    void saver.ingredient({ ...flour, price: 3 });
    await settle();
    await fail(refusal());
    expect(last()).toMatchObject({ late: true, change: { item: { price: 3 }, from: { price: 0.89 } } });
  });

  /** Her price waited, and the other device changed it meanwhile. */
  async function conflict() {
    const made = setup();
    const result = made.saver.ingredient({ ...flour, price: 0.99 });
    await settle();
    await made.fail(offline());
    await expect(result).resolves.toMatchObject({ kind: 'waiting' });
    void made.saver.kick();
    await settle();
    await made.answer({ kind: 'changed-elsewhere', theirs: { ...flour, price: 1.29 } });
    const price = () => made.saver.view()!.ingredients[0]!.price;
    return { ...made, price };
  }

  it('leave the choice to her when the other device changed the price', async () => {
    const { saver, price, device } = await conflict();
    expect(price()).toBe(1.29);
    expect(saver.reports()).toMatchObject([{
      text: expect.stringMatching(/^The price of Flour is now 1,29\s€, changed on another device\. Yours was 0,99\s€\.$/),
      choice: { mine: 'Use mine', theirs: 'Keep theirs' },
    }]);
    // Her value is nowhere else, so it stays on the phone until she has chosen.
    expect(device.entries.size).toBe(1);
    await saver.dismiss(saver.reports()[0]!.id);
    expect(price()).toBe(1.29);
    expect(device.entries.size).toBe(0);
  });

  it('send hers again when she wants it', async () => {
    const { saver, price, device, last, texts } = await conflict();
    await saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(price()).toBe(0.99);
    expect(texts()).toEqual([]);
    expect(last()).toMatchObject({ late: false, change: { item: { price: 0.99 }, from: { price: 1.29 } } });
    expect(device.entries.size).toBe(1);
  });

  it('drop the question when she has typed another price since', async () => {
    const { saver, answer, texts, device } = await conflict();
    void saver.ingredient({ ...flour, price: 1.5 });
    await settle();
    await answer();
    expect(texts()).toEqual([]);
    expect(device.entries.size).toBe(0);
  });

  it('say so when refused', async () => {
    const { saver, fail, texts } = setup();
    void saver.ingredient({ ...flour, price: -1 });
    await settle();
    await fail(refusal());
    expect(texts()).toEqual([expect.stringMatching(/^Couldn’t save your change to Flour\. Yours was -1,00\s€\.$/)]);
  });
});

describe('an ingredient, with the value she started from', () => {
  const elsewhere = (fields: Partial<Ingredient>): Result => ({ kind: 'changed-elsewhere', theirs: { ...flour, ...fields } });
  const item = (saver: ReturnType<typeof setup>['saver']) => saver.view()!.ingredients[0]!;

  it('is shown at once, and compared also the first time', async () => {
    const { saver, last } = setup();
    void saver.ingredient({ ...flour, price: 0.99 }, flour);
    expect(item(saver).price).toBe(0.99);
    await settle();
    expect(last()).toMatchObject({ late: true, change: { item: { price: 0.99 }, from: { price: 0.89 } } });
  });

  it('changes only her fields, on what is here and on what this phone hadn’t heard of', async () => {
    const { saver, queryClient, last, answer, texts, device } = setup();
    queryClient.setQueryData<Workspace>(KEY, { ...stored(), ingredients: [{ ...flour, name: 'Flour T55' }] });
    const result = saver.ingredient({ ...flour, price: 0.99 }, flour);
    expect(item(saver)).toMatchObject({ name: 'Flour T55', price: 0.99 });
    await settle();
    await answer(elsewhere({ name: 'Flour T55', note: 'Mill' }));
    expect(last()).toMatchObject({ late: true, change: { item: { name: 'Flour T55', price: 0.99, note: 'Mill' } } });
    expect([...device.entries.values()]).toMatchObject([{ change: { item: { note: 'Mill' }, from: { note: 'Mill', price: 0.89 } } }]);
    await answer();
    await expect(result).resolves.toMatchObject({ kind: 'saved' });
    expect(item(saver)).toMatchObject({ name: 'Flour T55', price: 0.99, note: 'Mill' });
    expect(texts()).toEqual([]);
  });

  it.each([
    ['the price', { price: 0.99 }, { price: 1.29, note: 'Mill' }, /^The price of Flour is now 1,29\s€, changed on another device\. Yours was 0,99\s€\.$/],
    // A price belongs to its package: hers on theirs would make every cake wrong without a word.
    ['the price and its package', { price: 0.99 }, { amount: 500, unit: 'g' as const }, /Now: price 0,89\s€, package 500 g\. Yours: price 0,99\s€, package 1 kg\.$/],
  ])('asks when both changed %s, and hers then changes nothing else', async (_what, mine, theirs, text) => {
    const { saver, answer, texts, last } = setup();
    void saver.ingredient({ ...flour, ...mine }, flour);
    await settle();
    await answer(elsewhere(theirs));
    expect(item(saver)).toMatchObject(theirs);
    expect(texts()).toEqual([expect.stringMatching(text)]);
    await saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(last()).toMatchObject({ late: true, change: { item: { ...theirs, ...flour, ...mine, note: 'note' in theirs ? 'Mill' : '' }, from: theirs } });
    // Changed once more in between: asked again.
    await answer(elsewhere({ ...theirs, price: 2 }));
    expect(texts()).toHaveLength(1);
  });

  it('asks about a newer price that is already here, without sending hers', async () => {
    const { saver, queryClient, answer, texts, last } = setup();
    queryClient.setQueryData<Workspace>(KEY, { ...stored(), ingredients: [{ ...flour, price: 1.29 }] });
    // Undo: back from the 0,99 that she saved.
    void saver.ingredient(flour, { ...flour, price: 0.99 });
    await settle();
    expect(last().change).toMatchObject({ from: { price: 0.99 } });
    await answer(elsewhere({ price: 1.29 }));
    expect(texts()).toEqual([expect.stringMatching(/is now 1,29\s€, changed on another device\. Yours was 0,89\s€\.$/)]);
    expect(item(saver).price).toBe(1.29);
  });

  it('is saved already when they chose the same', async () => {
    const { saver, answer, calls, texts } = setup();
    const result = saver.ingredient({ ...flour, price: 0.99, checkedOn: '2026-12-22' }, flour);
    await settle();
    await answer(elsewhere({ price: 0.99, checkedOn: '2026-12-22', note: 'Mill' }));
    await expect(result).resolves.toMatchObject({ kind: 'saved' });
    expect(calls).toHaveLength(1);
    expect(item(saver).note).toBe('Mill');
    expect(texts()).toEqual([]);
  });

  it('keeps its start through two quick changes, and compares both', async () => {
    const { saver, last, answer, texts } = setup();
    void saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    void saver.ingredient({ ...flour, price: 0.99 }, flour);
    void saver.ingredient({ ...item(saver), note: 'Mill' }, item(saver));
    await settle();
    await answer();
    expect(last()).toMatchObject({ late: true, change: { item: { price: 0.99, note: 'Mill' }, from: { price: 0.89, note: '' } } });
    await answer(elsewhere({ name: 'Flour T55' }));
    expect(last().change).toMatchObject({ item: { name: 'Flour T55', price: 0.99, note: 'Mill' } });
    expect(texts()).toEqual([]);
  });

  it.each(['at once', 'while it is on its way', 'once it is asked'])(
    'keeps the question about her price when she adds the shop %s, and saves the shop', async (when) => {
      const { saver, answer, texts, last } = setup();
      const addShop = () => void saver.ingredient({ ...item(saver), note: 'Mill' }, item(saver));
      void saver.ingredient({ ...flour, price: 2 }, flour);
      if (when === 'at once') addShop();
      await settle();
      if (when === 'while it is on its way') addShop();
      await answer(elsewhere({ price: 9 }));
      if (when === 'once it is asked') addShop();
      await settle();
      if (when === 'while it is on its way') {
        // The second one was made on the first, so it speaks for both.
        expect(last().change).toMatchObject({ item: { price: 2, note: 'Mill' }, from: { price: 0.89, note: '' } });
        await answer(elsewhere({ price: 9 }));
      }
      expect(last().change).toMatchObject({ item: { price: 9, note: 'Mill' }, from: { price: 9, note: '' } });
      await answer();
      expect(texts()).toEqual([expect.stringMatching(/^The price of Flour is now 9,00\s€.*Yours was 2,00\s€\.$/)]);
      expect(item(saver)).toMatchObject({ price: 9, note: 'Mill' });
    });

  it('saves the shop at once, and asks about price and package together', async () => {
    const { saver, answer, texts, last } = setup();
    void saver.ingredient({ ...flour, price: 2, note: 'Mill' }, flour);
    await settle();
    await answer(elsewhere({ amount: 500, unit: 'g' }));
    // Her price never goes on their package, not even for a moment.
    const theirs = { price: 0.89, amount: 500, unit: 'g' };
    expect(last().change).toMatchObject({ item: { ...theirs, note: 'Mill' }, from: { ...theirs, note: '' } });
    await answer();
    expect(item(saver)).toMatchObject({ ...theirs, note: 'Mill' });
    expect(texts()).toEqual([expect.stringMatching(
      /^Flour was changed on another device\. Now: price 0,89\s€, package 500 g\. Yours: price 2,00\s€, package 1 kg\.$/)]);
    // And her answer brings both, with the shop still there.
    await saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(last().change).toMatchObject({ item: { price: 2, amount: 1, unit: 'kg', note: 'Mill' } });
  });

  it('that replaces a waiting one keeps what that one changed, also from an old form', async () => {
    const { saver, device } = setup();
    saver.setSending(false, true);
    // One form that stays open, saved three times.
    void saver.ingredient({ ...flour, price: 2 }, flour);
    void saver.ingredient({ ...flour, note: 'Mill' }, flour);
    void saver.ingredient({ ...flour, price: 3 }, flour);
    await settle();
    expect(item(saver)).toMatchObject({ price: 3, note: 'Mill' });
    expect([...device.entries.values()]).toMatchObject([{ change: { item: { price: 3, note: 'Mill' }, from: { price: 0.89, note: '' } } }]);
  });

  it('keeps a waiting price when she then wants her name after all', async () => {
    const { saver, answer } = setup();
    void saver.ingredient({ ...flour, name: 'Flour T55' }, flour);
    await settle();
    await answer(elsewhere({ name: 'Farinha' }));
    saver.setSending(false, true);
    void saver.ingredient({ ...item(saver), name: 'Flour', price: 2 }, item(saver));
    await saver.insist(saver.reports()[0]!.id);
    expect(item(saver)).toMatchObject({ name: 'Flour T55', price: 2 });
  });

  it('asks only about what she has not changed since', async () => {
    const { saver, answer, texts, last } = setup();
    void saver.ingredient({ ...flour, price: 2, note: 'Mill' }, flour);
    await settle();
    await answer(elsewhere({ price: 9, note: 'Shop' }));
    expect(texts()).toEqual([expect.stringMatching(/Yours: price 2,00\s€, note “Mill”/)]);
    void saver.ingredient({ ...item(saver), price: 3 }, item(saver));
    await settle();
    await answer();
    expect(texts()).toEqual(['The note of Flour is now “Shop”, changed on another device. Yours was “Mill”.']);
    await saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(last().change).toMatchObject({ item: { price: 3, note: 'Mill' } });
  });

  it('asks before bringing back one that was deleted there', async () => {
    const { saver, answer, texts } = setup();
    void saver.ingredient({ ...flour, price: 0.99 }, flour);
    await settle();
    await answer(elsewhere({ deletedAt: '2026-12-22T10:00:00Z' }));
    expect(texts()).toEqual([expect.stringMatching(/^Flour was deleted on another device\. Yours was 0,99\s€\.$/)]);
  });
});

describe('an ingredient, Undo and the other device', () => {
  const elsewhere = (fields: Partial<Ingredient>): Result => ({ kind: 'changed-elsewhere', theirs: { ...flour, ...fields } });
  const item = (saver: ReturnType<typeof setup>['saver']) => saver.view()!.ingredients[0]!;

  it('asks when the price she took back is stored, with a package from the other device on top', async () => {
    const { saver, fail, answer, texts, last } = setup();
    const mine = { ...flour, price: 103 };
    void saver.ingredient(mine, flour);
    await settle();
    // It arrived, but the reply didn't.
    await fail(offline());
    void saver.ingredient(flour, mine);
    await settle();
    await answer(elsewhere({ price: 103, amount: 500, unit: 'g' }));
    await answer(elsewhere({ price: 103, amount: 500, unit: 'g' }));
    expect(texts()).toEqual([expect.stringMatching(/Now: price 103,00\s€, package 500 g\. Yours: price 0,89\s€, package 1 kg\.$/)]);
    await saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(last().change).toMatchObject({ item: { price: 0.89, amount: 1, unit: 'kg' } });
  });

  it('saves the day of the check with the price, on whichever side that goes', async () => {
    const { saver, answer, last } = setup();
    // Only the name clashes, so the price goes ahead, with its day.
    void saver.ingredient({ ...flour, name: 'Hers', price: 2, checkedOn: '2026-12-22' }, flour);
    await settle();
    await answer(elsewhere({ name: 'Theirs', checkedOn: '2026-12-01' }));
    expect(last().change).toMatchObject({ item: { name: 'Theirs', price: 2, checkedOn: '2026-12-22' } });
    await answer();
    // The name alone brings no day.
    await saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(last().change).toMatchObject({ item: { name: 'Hers', price: 2, checkedOn: '2026-12-22' } });
    await answer();

    // Now the price clashes, and the shop goes ahead without her day.
    const now = item(saver);
    void saver.ingredient({ ...now, note: 'Mill', price: 3, checkedOn: '2026-12-23' }, now);
    await settle();
    await answer({ kind: 'changed-elsewhere', theirs: { ...now, price: 9, checkedOn: '2026-12-20' } });
    expect(last().change).toMatchObject({ item: { note: 'Mill', price: 9, checkedOn: '2026-12-20' } });
  });

  it('that she deleted herself comes back with an old form, without a question', async () => {
    for (const waits of [true, false]) {
      const { saver, answer, texts, last } = setup();
      void saver.remove('ingredients', 'flour');
      await settle();
      if (!waits) await answer();
      void saver.ingredient({ ...flour, price: 2 }, flour);
      await settle();
      if (waits) await answer();
      expect(last()).toMatchObject({ change: { type: 'ingredient', item: { price: 2, deletedAt: null }, from: { deletedAt: expect.any(String) } } });
      await answer();
      expect(texts()).toEqual([]);
      expect(item(saver)).toMatchObject({ price: 2, deletedAt: null });

      // Deleted there after that: then it is true.
      void saver.ingredient({ ...flour, price: 3 }, { ...flour, price: 2 });
      await settle();
      await answer(elsewhere({ price: 2, deletedAt: '2026-12-22T10:00:00Z' }));
      expect(texts()).toEqual([expect.stringMatching(/^Flour was deleted on another device\./)]);
    }
  });

  it('is as the example in rows.ts says', async () => {
    const { saver, device, queryClient, answer, texts } = setup();
    const kept = () => [...device.entries.values()][0]!.change;
    const cost = (price: number) => ({ 'price,amount,unit': JSON.stringify([price, 1, 'kg']) });
    const mine = { ...flour, price: 0.99 };
    saver.setSending(false, true);
    void saver.ingredient(mine, flour);
    await settle();
    expect(kept()).toMatchObject({ item: { price: 0.99 }, from: { price: 0.89 }, touched: cost(0.99), news: ['price,amount,unit'] });
    void saver.ingredient(flour, mine);
    await settle();
    expect(kept()).toMatchObject({ item: { price: 0.89 }, from: { price: 0.89 }, touched: cost(0.89), news: [] });

    // The other way: 1,29 is on this phone before she taps Undo.
    void saver.ingredient(mine, flour);
    queryClient.setQueryData<Workspace>(KEY, { ...stored(), ingredients: [{ ...flour, price: 1.29 }] });
    void saver.ingredient(flour, mine);
    await settle();
    expect(kept()).toMatchObject({ item: { price: 0.89 }, from: { price: 0.99 }, touched: cost(0.89), news: ['price,amount,unit'] });
    saver.setSending(true);
    await settle();
    await answer(elsewhere({ price: 1.29 }));
    expect(texts()).toEqual([expect.stringMatching(/is now 1,29\s€, changed on another device\. Yours was 0,89\s€\.$/)]);
  });
});

describe('her usual costs, with the values she started from', () => {
  const elsewhere = (fields: Partial<Settings>): Result => ({ kind: 'changed-elsewhere', theirs: { ...DEFAULT_SETTINGS, ...fields } });
  const now = (saver: ReturnType<typeof setup>['saver']) => saver.view()!.settings;
  const mine = (fields: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...fields });

  it('are shown at once, compared also the first time, and only her fields change', async () => {
    const { saver, last, answer, texts } = setup();
    const result = saver.settings(mine({ hourlyRate: 20 }), DEFAULT_SETTINGS);
    expect(now(saver).hourlyRate).toBe(20);
    await settle();
    expect(last()).toMatchObject({ late: true, change: { from: DEFAULT_SETTINGS } });
    await answer(elsewhere({ box: 3 }));
    expect(last()).toMatchObject({ late: true, change: { settings: { hourlyRate: 20, box: 3 } } });
    await answer();
    await expect(result).resolves.toMatchObject({ kind: 'saved' });
    expect(now(saver)).toEqual(mine({ hourlyRate: 20, box: 3 }));
    expect(texts()).toEqual([]);
  });

  it('are a question when both changed the same, and hers then changes nothing else', async () => {
    const { saver, last, answer, texts } = setup();
    void saver.settings(mine({ hourlyRate: 20 }), DEFAULT_SETTINGS);
    await settle();
    await answer(elsewhere({ hourlyRate: 15, box: 3 }));
    expect(now(saver)).toEqual(mine({ hourlyRate: 15, box: 3 }));
    expect(texts()).toEqual([expect.stringMatching(/^The hourly rate is now 15,00\s€, changed on another device\. Yours was 20,00\s€\.$/)]);
    // Something else in the meantime leaves the question open.
    void saver.settings({ ...now(saver), energy: 2 }, now(saver));
    await settle();
    await answer();
    expect(texts()).toHaveLength(1);
    await saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(last().change).toMatchObject({ settings: { hourlyRate: 20, box: 3, energy: 2 } });
  });

  it('keep the box when the rate is changed twice in a form that stays open', async () => {
    const { saver, answer, last } = setup();
    saver.setSending(false, true);
    void saver.settings(mine({ hourlyRate: 20 }), DEFAULT_SETTINGS);
    void saver.settings(mine({ box: 9 }), DEFAULT_SETTINGS);
    void saver.settings(mine({ hourlyRate: 25 }), DEFAULT_SETTINGS);
    expect(now(saver)).toEqual(mine({ hourlyRate: 25, box: 9 }));
    saver.setSending(true);
    await settle();
    expect(last().change).toMatchObject({ settings: { hourlyRate: 25, box: 9 }, from: DEFAULT_SETTINGS });
    await answer();
    // Saved by herself: the same old form doesn't make that a change from elsewhere.
    void saver.settings(mine({ hourlyRate: 30 }), DEFAULT_SETTINGS);
    await settle();
    expect(last().change).toMatchObject({ settings: { hourlyRate: 30, box: 9 }, from: { hourlyRate: 25, box: 9 } });
  });

  it('ask nothing about a rate she took back before the answer came', async () => {
    const { saver, answer, texts, fail, last, device } = setup();
    void saver.settings(mine({ hourlyRate: 20 }), DEFAULT_SETTINGS);
    await settle();
    await fail(offline());
    void saver.settings(DEFAULT_SETTINGS, mine({ hourlyRate: 20 }));
    await settle();
    await answer(elsewhere({ hourlyRate: 15 }));
    // What is left has nothing of hers.
    await answer(elsewhere({ hourlyRate: 15 }));
    expect(last().change).toMatchObject({ settings: { hourlyRate: 12 } });
    expect(texts()).toEqual([]);
    expect(now(saver).hourlyRate).toBe(15);
    expect(device.entries.size).toBe(0);
  });

  it('take Undo as she saved it', async () => {
    const { saver, queryClient, answer, texts } = setup();
    queryClient.setQueryData<Workspace>(KEY, { ...stored(), settings: mine({ hourlyRate: 15 }) });
    void saver.settings(DEFAULT_SETTINGS, mine({ hourlyRate: 20 }));
    await settle();
    await answer(elsewhere({ hourlyRate: 15 }));
    expect(now(saver).hourlyRate).toBe(15);
    expect(texts()).toHaveLength(1);
  });
});

describe('delete and Undo', () => {
  it('hides at once, and shows again when refused', async () => {
    const { saver, cakes, fail, texts } = setup();
    void saver.remove('cakes', 'lemon');
    expect(cakes()).toEqual(['carrot']);
    await settle();
    await fail(refusal());
    expect(cakes()).toEqual(['lemon', 'carrot']);
    expect(texts()).toEqual(['Couldn’t delete Lemon cake.']);
  });

  it('takes an edit made right after Undo, while the delete is still on its way', async () => {
    const { saver, shown, cakes, versions, sent, answer } = setup();
    void saver.remove('cakes', 'lemon');
    const undone = saver.restore('cakes', 'lemon');
    expect(cakes()).toEqual(['lemon', 'carrot']);
    expect(shown().version).toBe(1);
    void saver.cake({ ...shown(), myPrice: 50 });
    await settle();
    await answer();
    await answer({ kind: 'saved', version: 3, cake: { ...lemon, version: 3 } });
    await expect(undone).resolves.toMatchObject({ kind: 'saved', cake: { version: 3 } });
    expect(sent()).toEqual(['remove', 'restore', 'cake']);
    expect(versions()).toEqual([3]);
  });

  it('does not take over the other phone’s edit with an edit made after Undo', async () => {
    const { saver, shown, versions, answer } = setup();
    void saver.remove('cakes', 'lemon');
    void saver.restore('cakes', 'lemon');
    void saver.cake({ ...shown(), myPrice: 50 });
    await settle();
    await answer();
    // Not the cake she deleted, so it comes without a version to build on.
    await answer({ kind: 'saved', cake: { ...lemon, version: 6, myPrice: 60 } });
    expect(versions()).toEqual([1]);
  });

  it('asks when the cake changed while the delete was waiting', async () => {
    const { saver, cakes, fail, answer, last } = setup();
    void saver.remove('cakes', 'lemon');
    await settle();
    await fail(offline());
    void saver.kick();
    await settle();
    expect(last()).toMatchObject({ late: true, change: { from: { version: 1 } } });
    await answer(theirs(2));
    expect(cakes()).toEqual(['lemon', 'carrot']);
    expect(saver.reports()).toMatchObject([{
      text: 'Lemon cake was changed on another device, so it wasn’t deleted.', choice: { mine: 'Delete it', theirs: 'Keep it' },
    }]);
    await saver.insist(saver.reports()[0]!.id);
    expect(cakes()).toEqual(['carrot']);
  });

  it('never puts the mark of a change into the confirmed copy', async () => {
    const { saver, queryClient, answer } = setup();
    void saver.remove('cakes', 'lemon');
    void saver.restore('cakes', 'lemon');
    await settle();
    await answer();
    // Done by another tab: the cake itself comes with the next refresh.
    await answer(saved());
    expect(queryClient.getQueryData<Workspace>(KEY)!.cakes.every((cake) => !('after' in cake))).toBe(true);
  });
});

describe('her version over theirs', () => {
  it('is saved over the changed cake, and its draft goes', async () => {
    const { saver, versions, answer, device } = setup();
    const first = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await answer(theirs(7));
    const problem = await first as Extract<SaveProblem, { kind: 'changed-elsewhere' }>;
    const result = saver.keepMine(problem.mine, problem.theirs);
    await settle();
    expect(versions()).toEqual([1, 7]);
    expect(device.kept()).toHaveLength(1);
    await answer(saved(8));
    await expect(result).resolves.toMatchObject({ kind: 'saved', cake: { myPrice: 48, version: 8 } });
    expect(device.kept()).toEqual([]);
  });

  it('brings back a cake deleted elsewhere, and saves hers', async () => {
    const { saver, shown, sent, versions, answer, last } = setup();
    const result = saver.keepMine({ ...lemon, myPrice: 48 }, null);
    expect(shown().myPrice).toBe(48);
    await settle();
    expect(last().change).toMatchObject({ type: 'restore', over: true });
    await answer({ kind: 'saved', version: 3, cake: { ...lemon, version: 3 } });
    expect(sent()).toEqual(['restore', 'cake']);
    expect(versions()).toEqual([3]);
    await answer(saved(4));
    await expect(result).resolves.toMatchObject({ kind: 'saved', cake: { version: 4 } });
  });

  it('asks again when someone else brought it back first', async () => {
    const { saver, versions, answer } = setup();
    void saver.keepMine({ ...lemon, myPrice: 48 }, null);
    await settle();
    await answer({ kind: 'saved', cake: { ...lemon, version: 5, myPrice: 60 } });
    expect(versions()).toEqual([1]);
  });
});

describe('two tabs', () => {
  /** A change left on the phone, and two tabs that both start with it. */
  async function two() {
    const device = phone();
    const closed = setup({ device });
    void closed.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    closed.saver.stop();
    const one = setup({ device });
    const other = setup({ device });
    await settle();
    return { device, one, other };
  }

  it('send a change once, and both show it as saved', async () => {
    const { one, other } = await two();
    expect(one.calls.length + other.calls.length).toBe(1);
    await one.answer(saved(2));
    expect(other.calls).toHaveLength(0);
    expect(other.shown()).toMatchObject({ myPrice: 48, version: 2 });
    expect(other.saver.state().kind).toBe('idle');
  });

  it('lose nothing when one replaces a change that the other is just sending', async () => {
    const device = phone();
    const one = setup({ device });
    void one.saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    void one.saver.ingredient({ ...flour, price: 2 });
    await settle();
    const other = setup({ device });
    await settle();
    // The first tab loses its turn, and the other one goes on with both.
    await one.fail(offline());
    await other.answer();
    expect(other.last().change).toMatchObject({ item: { price: 2 } });
    void one.saver.ingredient({ ...flour, price: 3 });
    await settle();
    await other.answer();
    // Still on the phone, and sent by the tab she made it in.
    expect([...device.entries.values()]).toMatchObject([{ change: { item: { price: 3 } } }]);
    void one.saver.kick();
    await settle();
    expect(one.last().change).toMatchObject({ item: { price: 3 } });
  });

  it('do not try a failed one again', async () => {
    const { one, other, device } = await two();
    await one.fail(refusal());
    expect(other.calls).toHaveLength(0);
    expect(other.shown().myPrice).toBe(40);
    expect(device.kept()).toHaveLength(1);
  });

  it('take it as unsent when the turn never comes', async () => {
    const { saver, device, calls } = setup();
    device.outbox.inTurn = async () => undefined;
    await expect(saver.cake({ ...lemon, myPrice: 48 })).resolves.toMatchObject({ kind: 'waiting' });
    expect(calls).toHaveLength(0);
    expect(saver.state().kind).toBe('waiting');
  });
});

describe('what another tab leaves behind', () => {
  it('is picked up by a tab that was open all along, and counts when signing out', async () => {
    const device = phone();
    const open = setup({ device });
    await settle();
    const other = setup({ device });
    void other.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    // Also while the other tab is still there: signing out would clear its change too.
    await open.saver.start();
    expect(open.saver.unsaved()).toEqual(['Lemon cake']);
    expect(open.shown().myPrice).toBe(48);
    other.saver.stop();
    device.closeTab();
    await settle();
    void open.saver.kick();
    await settle();
    expect(open.versions()).toEqual([1]);
    await open.answer(saved(2));
    expect(open.shown()).toMatchObject({ myPrice: 48, version: 2 });
  });

  it('does not come back when it was finished or closed while being read', async () => {
    const { saver, device, answer, fail, shown, texts } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    const before = await device.outbox.load();
    const { load } = device.outbox;
    let read!: () => void;
    device.outbox.load = async () => {
      await new Promise<void>((resolve) => { read = resolve; });
      return before;
    };
    const again = saver.start();
    await answer(saved(2));
    read();
    await again;
    expect(saver.state().kind).toBe('idle');

    // One that a newer change has just taken the place of.
    device.outbox.load = load;
    void saver.cake({ ...shown(), onMenu: true });
    void saver.ingredient({ ...flour, price: 2 });
    await settle();
    const replaced = await device.outbox.load();
    device.outbox.load = async () => replaced;
    void saver.ingredient({ ...flour, price: 3 });
    await saver.start();
    await answer(saved(3));
    expect(saver.state().names).toEqual(['Flour']);
    await answer();
    expect(saver.state().kind).toBe('idle');

    device.outbox.load = load;
    void saver.cake({ ...shown(), myPrice: -1 });
    await settle();
    await fail(refusal());
    const late = await device.outbox.load();
    device.outbox.load = async () => late;
    await saver.dismiss(saver.reports()[0]!.id);
    await saver.start();
    expect(texts()).toEqual([]);
  });

  it('takes a message away that she closed there', async () => {
    const device = phone();
    const one = setup({ device });
    void one.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await one.fail(refusal());
    const other = setup({ device });
    await settle();
    expect(other.texts()).toHaveLength(1);
    await one.saver.dismiss(one.saver.reports()[0]!.id);
    await other.saver.start();
    expect(other.texts()).toEqual([]);
  });

  it('is not sent when she closed it there, but is when it vanished without a note', async () => {
    const device = phone();
    const first = setup({ device });
    void first.saver.ingredient({ ...flour, price: 0.99 });
    void first.saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 });
    await settle();
    const [price, rate] = [...device.entries.keys()];
    await first.fail(offline());
    await device.outbox.close(price!);
    device.entries.delete(rate!);
    void first.saver.kick();
    await settle();
    expect(first.calls).toHaveLength(2);
    expect(first.last()).toMatchObject({ late: true, change: { type: 'settings' } });
  });
});

describe('a change that vanished from the phone', () => {
  async function vanished(owner = async () => true) {
    const made = setup({ owner });
    void made.saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await made.fail(offline());
    made.device.entries.clear();
    return made;
  }

  it('is kept there again before it is sent', async () => {
    const { saver, device, calls } = await vanished();
    void saver.kick();
    await settle();
    expect(calls).toHaveLength(2);
    expect([...device.entries.values()]).toMatchObject([{ change: { cake: { myPrice: 48 } } }]);
    expect(saver.state().kept).toBe(true);
  });

  it('is sent although it can’t be kept, and she is told', async () => {
    const { saver, device, calls } = await vanished();
    device.refuses.outbox = true;
    void saver.kick();
    await settle();
    expect(calls).toHaveLength(2);
    expect(saver.state()).toMatchObject({ kind: 'waiting', kept: false });
  });

  it('is not written back after she signed out in another tab', async () => {
    let hers = true;
    const { saver, device, calls } = await vanished(async () => hers);
    hers = false;
    void saver.kick();
    await settle();
    expect(calls).toHaveLength(1);
    expect(device.entries.size).toBe(0);
  });
});

describe('without a connection', () => {
  it('a change is taken, shown and kept, and told as waiting', async () => {
    const { saver, shown, device, calls, versions, answer } = setup();
    saver.setSending(false, true);
    const first = saver.cake({ ...shown(), myPrice: 48 });
    expect(shown().myPrice).toBe(48);
    await expect(first).resolves.toMatchObject({ kind: 'waiting', cake: { myPrice: 48, after: expect.any(String) } });
    expect(device.entries.size).toBe(1);
    await expect(saver.cake({ ...shown(), onMenu: true })).resolves.toMatchObject({ kind: 'waiting' });
    expect(calls).toEqual([]);
    expect(saver.state()).toMatchObject({ kind: 'waiting', kept: true });
    saver.setSending(true);
    await settle();
    await answer(saved(2));
    await answer(saved(3));
    expect(versions()).toEqual([1, 2]);
    expect(shown()).toMatchObject({ myPrice: 48, onMenu: true, version: 3 });
  });
});

describe('a change in the moment she makes it', () => {
  it('is safe before anything is awaited, and there at the next start, once', async () => {
    const device = phone();
    const { put } = device.outbox;
    const first = setup({ device });
    device.outbox.put = () => new Promise(() => {}); // the page goes away
    void first.saver.cake({ ...lemon, myPrice: 48 });
    expect(device.steps).toEqual(['hold']);
    first.saver.stop();
    device.outbox.put = put;
    const again = setup({ device });
    await settle();
    expect(again.shown().myPrice).toBe(48);
    expect(again.versions()).toEqual([1]);
    await again.answer(saved(2));
    again.saver.stop();
    const third = setup({ device });
    await settle();
    expect(third.calls).toEqual([]);
  });
});

describe('a price', () => {
  /** The other device's cake, by default with another description. */
  const elsewhere = (version: number, fields: Partial<Cake>): Result =>
    ({ kind: 'changed-elsewhere', theirs: { ...lemon, description: 'Theirs', version, ...fields } });

  it('builds on the newest cake as long as its price is the one she saw', async () => {
    const { saver, queryClient, last } = setup();
    queryClient.setQueryData<Workspace>(KEY, { ...stored(), cakes: [{ ...lemon, version: 2, description: 'Theirs' }] });
    void saver.price(lemon, 48);
    await settle();
    expect(last().change).toMatchObject({ cake: { version: 2, description: 'Theirs', myPrice: 48 } });
  });

  it('goes out with what she saw when the price has changed since she began', async () => {
    const { saver, queryClient, versions, answer, last } = setup();
    queryClient.setQueryData<Workspace>(KEY, { ...stored(), cakes: [{ ...lemon, version: 2, myPrice: 70 }] });
    void saver.price(lemon, 48);
    await settle();
    await answer(elsewhere(2, { myPrice: 70 }));
    expect(versions()).toEqual([1]);
    expect(last().change).toMatchObject({ cake: { myPrice: 48 } });
  });

  it('is put on what the other device changed about the rest, without a question', async () => {
    const { saver, texts, answer, last, device } = setup();
    const result = saver.price(lemon, 48);
    await settle();
    await answer(elsewhere(2, {}));
    expect(last().change).toMatchObject({ cake: { version: 2, description: 'Theirs', myPrice: 48 } });
    // Decided for good, also if she closes the app now.
    expect([...device.entries.values()]).toMatchObject([{ change: { cake: { version: 2, description: 'Theirs' } } }]);
    await answer(saved(3));
    await expect(result).resolves.toMatchObject({ kind: 'saved', cake: { version: 3, description: 'Theirs', myPrice: 48 } });
    expect(texts()).toEqual([]);
    expect(saver.questions()).toEqual([]);
  });

  it('is saved already when the other device chose the same one', async () => {
    const { saver, shown, answer, calls } = setup();
    const result = saver.price(lemon, 48);
    await settle();
    await answer(elsewhere(2, { myPrice: 48 }));
    await expect(result).resolves.toMatchObject({ kind: 'saved', cake: { version: 2, description: 'Theirs', myPrice: 48 } });
    expect(calls).toHaveLength(1);
    expect(shown()).toMatchObject({ version: 2, description: 'Theirs', myPrice: 48 });
  });

  it('never lets a copy from before that go over the other device’s change', async () => {
    const { saver, shown, versions, answer } = setup();
    void saver.price(lemon, 48);
    const copy = shown();
    await settle();
    await answer(elsewhere(2, {}));
    await answer(saved(3));
    void saver.cake({ ...copy, onMenu: true });
    await settle();
    expect(versions()).toEqual([1, 2, 1]);
  });

  /** Both changed the price. */
  async function asked(device = phone()) {
    const made = setup({ device });
    const stopAsking = made.saver.askPrices();
    void made.saver.price(lemon, 48);
    await settle();
    await made.answer(elsewhere(2, { myPrice: 70 }));
    return { ...made, stopAsking };
  }

  it('becomes a question, that is still there after a restart until she answers', async () => {
    const device = phone();
    const { saver, texts, stopAsking, shown } = await asked(device);
    expect(shown().myPrice).toBe(70);
    const question = { id: expect.any(String), mine: { description: 'Theirs', myPrice: 48, version: 2 }, theirs: { myPrice: 70 } };
    expect(saver.questions()).toMatchObject([question]);
    expect(texts()).toEqual([]);
    // Without a screen that asks, the shell says it.
    stopAsking();
    expect(texts()).toEqual([LEMON_FAILED]);

    const again = setup({ device });
    again.saver.askPrices();
    await settle();
    expect(again.saver.questions()).toMatchObject([question]);
    expect(again.texts()).toEqual([]);
    expect(again.calls).toEqual([]);
    const { mine, theirs: other } = again.saver.questions()[0]!;
    void again.saver.keepMine(mine, other);
    expect(again.saver.questions()).toEqual([]);
    await settle();
    expect(again.last().change).toMatchObject({ cake: { version: 2, description: 'Theirs', myPrice: 48 } });
    again.saver.stop();
    // Answered, and not yet saved: it isn't asked again.
    const third = setup({ device });
    third.saver.askPrices();
    await settle();
    expect(third.saver.questions()).toEqual([]);
    expect(third.shown().myPrice).toBe(48);
  });

  it('goes away for good when she keeps theirs', async () => {
    const device = phone();
    const { saver, texts } = await asked(device);
    await saver.giveUp(saver.questions()[0]!.mine);
    expect(saver.questions()).toEqual([]);
    expect(texts()).toEqual([]);
    expect(device.entries.size).toBe(0);
    expect(device.kept()).toEqual([]);
  });

  it('is asked about again when they changed it once more, and not when only the rest', async () => {
    const { saver, answer, versions } = await asked();
    let [question] = saver.questions();
    void saver.keepMine(question!.mine, question!.theirs);
    await settle();
    await answer(elsewhere(3, { myPrice: 72 }));
    [question] = saver.questions();
    expect(question).toMatchObject({ mine: { myPrice: 48 }, theirs: { myPrice: 72 } });
    void saver.keepMine(question!.mine, question!.theirs);
    await settle();
    await answer(elsewhere(4, { myPrice: 72, description: 'Newer' }));
    expect(saver.questions()).toEqual([]);
    expect(versions()).toEqual([1, 2, 3, 4]);
  });

  it('asks once for two quick prices, about the last', async () => {
    const { saver, shown, answer } = setup();
    saver.askPrices();
    const seen: unknown[] = [];
    saver.subscribe(() => { saver.questions().forEach(({ mine }) => seen.push(mine.myPrice)); });
    void saver.price(shown(), 48);
    void saver.price(shown(), 50);
    await settle();
    await answer(elsewhere(2, { myPrice: 70 }));
    await answer(elsewhere(2, { myPrice: 70 }));
    expect(new Set(seen)).toEqual(new Set([50]));
    expect(saver.questions()).toHaveLength(1);
  });

  it('keeps every question, for one cake after the other', async () => {
    const { saver, answer } = setup();
    saver.askPrices();
    void saver.price(lemon, 48);
    void saver.price(carrot, 30);
    await settle();
    await answer(elsewhere(2, { myPrice: 70 }));
    const [first] = saver.questions();
    await answer({ kind: 'changed-elsewhere', theirs: { ...carrot, version: 2, myPrice: 31 } });
    expect(saver.questions().map(({ mine }) => mine.name)).toEqual(['Lemon cake', 'Carrot cake']);
    expect(saver.questions()[0]).toBe(first);
  });

  it('asks about a cake deleted elsewhere, once', async () => {
    const { saver, answer, texts, last } = setup();
    saver.askPrices();
    void saver.price(lemon, 48);
    await settle();
    await answer({ kind: 'changed-elsewhere', theirs: null });
    const [question] = saver.questions();
    expect(question).toMatchObject({ mine: { myPrice: 48 }, theirs: null });
    void saver.keepMine(question!.mine, null);
    await settle();
    expect(last().change.type).toBe('restore');
    // Someone else had brought it back, with another price: now there are two sides.
    await answer({ kind: 'saved', cake: { ...lemon, version: 5, myPrice: 60 } });
    await answer(elsewhere(5, { myPrice: 60 }));
    expect(saver.questions()).toMatchObject([{ mine: { myPrice: 48, description: 'Theirs' }, theirs: { myPrice: 60 } }]);
    expect(texts()).toEqual([]);
  });

  it('goes on their cake, not on this phone’s old one, when it was deleted there', async () => {
    const { saver, answer, last, versions, device } = setup();
    saver.askPrices();
    void saver.price(lemon, 48);
    await settle();
    await answer({ kind: 'changed-elsewhere', theirs: null });
    void saver.keepMine(saver.questions()[0]!.mine, null);
    await settle();
    device.steps.length = 0;
    await answer({ kind: 'saved', version: 5, cake: { ...lemon, version: 5, myPrice: 70, description: 'Theirs' } });
    expect(last().change).toMatchObject({ cake: { version: 5, description: 'Theirs', myPrice: 48 } });
    // On the phone before the first step is done, or a restart would send the old recipe.
    expect(device.steps.slice(0, 2)).toEqual(['put', 'finish']);
    await answer(saved(6));
    expect(versions()).toEqual([1, 5]);
    expect(saver.questions()).toEqual([]);
  });

  describe('made on top of a recipe edit', () => {
    it.each([
      ['waits', 'hers', false], ['waits', 'theirs', false], ['has failed', 'hers', true], ['has failed', 'theirs', true],
    ])('that %s keeps the edit’s message and draft, whichever price she chooses: %s', async (_what, choice, failedFirst) => {
      const { saver, shown, answer, texts, device } = setup();
      saver.askPrices();
      void saver.cake({ ...shown(), description: 'Her edit' });
      const from = shown();
      if (!failedFirst) void saver.price(from, 48);
      await settle();
      await answer(elsewhere(2, { myPrice: 70 }));
      // From the cake she saw before the edit failed.
      if (failedFirst) void saver.price(from, 48);
      await settle();
      expect(texts()).toEqual([LEMON_FAILED]);
      await answer(elsewhere(2, { myPrice: 70 }));
      const [question] = saver.questions();
      expect(question).toMatchObject({ mine: { myPrice: 48, description: 'Theirs' } });
      if (choice === 'hers') {
        void saver.keepMine(question!.mine, question!.theirs);
        await settle();
        await answer(saved(3));
      } else await saver.giveUp(question!.mine);
      expect(saver.questions()).toEqual([]);
      expect(texts()).toEqual([LEMON_FAILED]);
      expect(device.kept()).toMatchObject([{ description: 'Her edit', myPrice: 40 }]);
      expect(device.entries.size).toBe(1);
    });
  });

  it('can be undone, but not over a newer one from the other device', async () => {
    const { saver, shown, answer, queryClient, last } = setup();
    saver.askPrices();
    const first = saver.price(shown(), 48);
    await settle();
    await answer(saved(2));
    const { cake } = await first as Extract<SaveOutcome, { kind: 'saved' }>;
    // Loaded here while the message with Undo was still on screen.
    const newer = { ...lemon, version: 3, myPrice: 70 };
    queryClient.setQueryData<Workspace>(KEY, { ...stored(), cakes: [newer] });
    void saver.price(cake!, 40);
    await settle();
    expect(last().change).toMatchObject({ cake: { version: 2 } });
    await answer({ kind: 'changed-elsewhere', theirs: newer });
    expect(saver.questions()).toMatchObject([{ mine: { myPrice: 40 }, theirs: { myPrice: 70 } }]);
  });

  it('can be undone without a connection', async () => {
    const { saver, shown, answer, versions } = setup();
    saver.setSending(false, true);
    const first = await saver.price(shown(), 48) as Extract<SaveOutcome, { kind: 'waiting' }>;
    await saver.price(first.cake!, 40);
    expect(shown().myPrice).toBe(40);
    saver.setSending(true);
    await settle();
    await answer(saved(2));
    await answer(saved(3));
    expect(versions()).toEqual([1, 2]);
  });
});

describe('what the menu shows', () => {
  const elsewhere = (version: number, fields: Partial<Cake>): Result => ({ kind: 'changed-elsewhere', theirs: { ...lemon, version, ...fields } });
  const asking = () => {
    const made = setup();
    made.saver.askPrices();
    made.saver.askMenu();
    return made;
  };
  const cakeSent = (made: ReturnType<typeof setup>) => (made.last().change as { cake: Cake }).cake;

  it('changes only its own fields, and never settles a price below it', async () => {
    for (const how of ['switches', 'a weight']) {
      const made = asking();
      const { saver, shown, answer, texts } = made;
      void saver.price(shown(), 70);
      await settle();
      if (how === 'switches') for (let tap = 0; tap < 3; tap += 1) void saver.menu(shown(), { onMenu: !shown().onMenu });
      else void saver.menu(shown(), { weightLabel: '1,2 kg' });
      await answer(elsewhere(2, { myPrice: 80 }));
      const on = how === 'switches' ? { onMenu: true } : { weightLabel: '1,2 kg' };
      for (let version = 2; saver.state().kind !== 'idle'; version += 1) {
        expect(cakeSent(made)).toMatchObject({ myPrice: 80, version });
        await answer(saved(version + 1));
      }
      expect(shown()).toMatchObject({ myPrice: 80, ...on });
      expect(saver.questions()).toMatchObject([{ mine: { myPrice: 70 }, theirs: { myPrice: 80 } }]);
      expect(texts()).toEqual([]);
      // Her answer goes on the cake as it is by now.
      void saver.keepMine(saver.questions()[0]!.mine, saver.questions()[0]!.theirs);
      expect(shown()).toMatchObject({ myPrice: 70, ...on });
    }
  });

  it('goes on the stored cake when the recipe below it fails, which keeps it for her', async () => {
    const made = asking();
    const { saver, shown, answer, fail, texts, device } = made;
    void saver.cake({ ...shown(), name: 'Lemon tart' });
    void saver.menu(shown(), { weightLabel: '1,2 kg' });
    void saver.menu(shown(), { onMenu: true });
    await settle();
    await fail(refusal());
    expect(cakeSent(made)).toMatchObject({ name: 'Lemon cake', weightLabel: '1,2 kg', onMenu: false, version: 1 });
    await answer(saved(2));
    expect(cakeSent(made)).toMatchObject({ name: 'Lemon cake', weightLabel: '1,2 kg', onMenu: true, version: 2 });
    await answer(saved(3));
    expect(device.kept()).toMatchObject([{ name: 'Lemon tart', weightLabel: '1,2 kg', onMenu: true }]);
    expect(texts()).toEqual(['Couldn’t save your change to Lemon tart.']);
  });

  it('is in a recipe she saves after answering, instead of the old text over theirs', async () => {
    const made = asking();
    const { saver, shown, answer } = made;
    void saver.menu(shown(), { weightLabel: 'hers' });
    await settle();
    await answer(elsewhere(2, { weightLabel: 'theirs' }));
    void saver.keepMine(saver.menuQuestions()[0]!.mine, saver.menuQuestions()[0]!.theirs);
    void saver.cake({ ...shown(), name: 'Lemon tart' });
    await settle();
    await answer(saved(3));
    expect(cakeSent(made)).toMatchObject({ name: 'Lemon tart', weightLabel: 'hers', version: 3 });
  });

  it('stays when the other device changed another text', async () => {
    const made = asking();
    const { saver, shown, answer, texts } = made;
    void saver.price(shown(), 70);
    void saver.menu(shown(), { onMenu: true });
    await settle();
    await answer(elsewhere(2, { description: 'Theirs' }));
    await answer(saved(3));
    expect(cakeSent(made)).toMatchObject({ myPrice: 70, description: 'Theirs', onMenu: true });
    await answer(saved(4));
    expect(shown()).toMatchObject({ myPrice: 70, description: 'Theirs', onMenu: true });
    expect(texts()).toEqual([]);
  });

  it('asks about two clashes in a row, and the rest is saved at once', async () => {
    const made = asking();
    const { saver, shown, answer } = made;
    void saver.menu(shown(), { weightLabel: 'hers', description: 'Hers' });
    void saver.price(shown(), 70);
    await settle();
    const theirs = { weightLabel: 'theirs', myPrice: 80 };
    await answer(elsewhere(2, theirs));
    expect(cakeSent(made)).toMatchObject({ ...theirs, description: 'Hers', version: 2 });
    await answer(saved(3));
    await answer(elsewhere(3, { ...theirs, description: 'Hers' }));
    expect(saver.menuQuestions()).toMatchObject([{ fields: { weightLabel: 'hers' }, theirs: { weightLabel: 'theirs' } }]);
    expect(saver.questions()).toMatchObject([{ mine: { myPrice: 70 }, theirs: { myPrice: 80 } }]);
    // One answer leaves the other question.
    const [{ mine, theirs: other }] = saver.menuQuestions() as [ReturnType<typeof saver.menuQuestions>[number]];
    void saver.keepMine(mine, other);
    await settle();
    expect(cakeSent(made)).toMatchObject({ weightLabel: 'hers', description: 'Hers', myPrice: 80 });
    await answer(saved(4));
    expect(saver.menuQuestions()).toEqual([]);
    expect(saver.questions()).toHaveLength(1);
  });

  it('takes an unfinished recipe along in the same moment, and the copy in an open editor', async () => {
    const { saver, shown, answer, versions, device } = asking();
    const copy = { ...shown(), name: 'Lemon tart' };
    device.keptDrafts.set('lemon/edit', { cake: copy, source: 'edit', changedAt: '', base: lemon });
    void saver.menu(shown(), { weightLabel: '1,2 kg' });
    const [draft] = [...device.keptDrafts.values()];
    expect(draft).toMatchObject({ cake: { name: 'Lemon tart', weightLabel: '1,2 kg', after: shown().after }, base: { weightLabel: '1,2 kg' } });
    void saver.menu(shown(), { onMenu: true });
    // The editor saves the copy it began with.
    void saver.cake(copy);
    expect(shown()).toMatchObject({ name: 'Lemon tart', weightLabel: '1,2 kg', onMenu: true });
    await settle();
    await answer(saved(2));
    await answer(saved(3));
    await answer(saved(4));
    expect(versions()).toEqual([1, 2, 3]);
    expect(shown()).toMatchObject({ name: 'Lemon tart', weightLabel: '1,2 kg', onMenu: true, version: 4 });
  });

  it('can be undone, also over a refused text, which no recipe keeps', async () => {
    const { saver, shown, answer, fail, texts, device } = asking();
    device.keptDrafts.set('lemon/edit', { cake: { ...lemon, name: 'Lemon tart' }, source: 'edit', changedAt: '' });
    const first = saver.menu(shown(), { weightLabel: '1 kg' });
    await settle();
    await answer(saved(2));
    const { cake } = await first as Extract<SaveOutcome, { kind: 'saved' }>;
    void saver.menu(cake!, { weightLabel: '' });
    await settle();
    await answer(saved(3));
    expect(shown()).toMatchObject({ weightLabel: '', version: 3 });

    void saver.menu(shown(), { weightLabel: 'far too long' });
    await settle();
    await fail(refusal());
    expect(device.kept()).toMatchObject([{ name: 'Lemon tart', weightLabel: '' }]);
    expect(texts()).toEqual(['Couldn’t save the weight of Lemon cake. Yours was “far too long”.']);
    void saver.menu(shown(), { weightLabel: '2 kg' });
    expect(texts()).toEqual([]);
  });

  it('is asked about by the shell when no screen does, also after a restart', async () => {
    const device = phone();
    const { saver, shown, answer } = setup({ device });
    void saver.menu(shown(), { weightLabel: 'hers' });
    await settle();
    await answer(elsewhere(2, { weightLabel: 'theirs' }));
    saver.stop();
    const again = setup({ device });
    await settle();
    expect(again.texts()).toEqual(['The weight of Lemon cake is now “theirs”, changed on another device. Yours was “hers”.']);
    await again.saver.insist(again.saver.reports()[0]!.id);
    await settle();
    expect(again.last().change).toMatchObject({ cake: { weightLabel: 'hers', version: 2 } });
    expect(again.texts()).toEqual([]);
  });

  it('can bring back a cake that was deleted on the other device', async () => {
    const made = setup();
    const { saver, shown, answer, texts, last } = made;
    void saver.menu(shown(), { weightLabel: 'hers' });
    await settle();
    await answer({ kind: 'changed-elsewhere', theirs: null });
    expect(texts()).toEqual(['Lemon cake was deleted on another device. Yours was “hers”.']);
    void saver.insist(saver.reports()[0]!.id);
    await settle();
    expect(last().change.type).toBe('restore');
    await answer({ kind: 'saved', version: 5, cake: { ...lemon, version: 5, weightLabel: 'old', description: 'Theirs' } });
    expect(cakeSent(made)).toMatchObject({ version: 5, weightLabel: 'hers', description: 'Theirs' });
  });
});

describe('a cake that was deleted on the other device', () => {
  const gone: Result = { kind: 'changed-elsewhere', theirs: null };
  const back: Result = { kind: 'saved', version: 5, cake: { ...lemon, version: 5, description: 'Theirs', weightLabel: 'old' } };
  const cakeSent = (made: ReturnType<typeof setup>) => (made.last().change as { cake: Cake }).cake;
  const all = ({ saver }: ReturnType<typeof setup>) => [...saver.questions(), ...saver.menuQuestions()];
  /** Price and weight changed. `answered`: how many of the two have their answer. */
  async function both(order: 'price first' | 'weight first', answered: 1 | 2, device = phone()) {
    const made = setup({ device });
    made.saver.askPrices();
    made.saver.askMenu();
    const { saver, shown, answer } = made;
    if (order === 'price first') void saver.price(shown(), 70);
    void saver.menu(shown(), { weightLabel: '1,2 kg' });
    if (order === 'weight first') void saver.price(shown(), 70);
    await settle();
    for (let count = 0; count < answered; count += 1) await answer(gone);
    return made;
  }

  it.each(['price first', 'weight first'] as const)('is asked about once, and comes back with everything: %s', async (order) => {
    const device = phone();
    await both(order, 2, device).then(({ saver }) => saver.stop());
    // Also after a restart.
    const made = setup({ device });
    made.saver.askPrices();
    made.saver.askMenu();
    await settle();
    expect(all(made)).toMatchObject([{ theirs: null, mine: { myPrice: 70, weightLabel: '1,2 kg' }, fields: { myPrice: 70, weightLabel: '1,2 kg' } }]);
    void made.saver.keepMine(all(made)[0]!.mine, null);
    await settle();
    await made.answer(back);
    // Each by itself again, so that a refused text doesn't hold up the price.
    expect(cakeSent(made)).toMatchObject({ version: 5, myPrice: 40, weightLabel: '1,2 kg', description: 'Theirs' });
    await made.answer(saved(6));
    expect(cakeSent(made)).toMatchObject({ version: 6, myPrice: 70, weightLabel: '1,2 kg', description: 'Theirs' });
    await made.answer(saved(7));
    expect(all(made)).toEqual([]);
    expect(made.texts()).toEqual([]);
    expect(device.entries.size).toBe(0);
    expect(device.kept()).toEqual([]);
  });

  it.each(['price first', 'weight first'] as const)('stays deleted, with nothing left to ask: %s', async (order) => {
    const made = await both(order, 2);
    await made.saver.giveUp(all(made)[0]!.mine);
    expect(all(made)).toEqual([]);
    expect(made.device.entries.size).toBe(0);
    expect(made.device.kept()).toEqual([]);
  });

  it('comes back with a change that was still on its way when she answered', async () => {
    const made = await both('price first', 1);
    void made.saver.keepMine(all(made)[0]!.mine, null);
    await settle();
    await made.answer(gone);
    expect(all(made)).toEqual([]);
    expect(made.last().change.type).toBe('restore');
    await made.answer(back);
    for (let version = 6; made.saver.state().kind !== 'idle'; version += 1) await made.answer(saved(version));
    expect(made.shown()).toMatchObject({ myPrice: 70, weightLabel: '1,2 kg', description: 'Theirs' });
    expect(all(made)).toEqual([]);
  });

  it.each(['giveUp', 'dismiss'] as const)('is not asked about again for a change that was still on its way: %s', async (how) => {
    const made = await both('price first', 1);
    const [{ id, mine }] = all(made) as unknown as [{ id: string; mine: ShownCake }];
    await (how === 'giveUp' ? made.saver.giveUp(mine) : made.saver.dismiss(id));
    await made.answer(gone);
    expect(all(made)).toEqual([]);
    expect(made.texts()).toEqual([]);
    expect(made.device.entries.size).toBe(0);
    // What she changes after that is something new.
    void made.saver.menu({ ...lemon }, { weightLabel: 'new' });
    await settle();
    await made.answer(gone);
    expect(all(made)).toHaveLength(1);
  });
});

describe('a cake that she deleted herself, or meant to', () => {
  const gone: Result = { kind: 'changed-elsewhere', theirs: null };
  const asking = () => {
    const made = setup();
    made.saver.askPrices();
    return made;
  };

  it('is not said to be deleted by another device when she takes back an older weight', async () => {
    const { saver, shown, answer, texts } = asking();
    const first = saver.menu(shown(), { weightLabel: '1 kg' });
    await settle();
    await answer(saved(2));
    const { cake } = await first as Extract<SaveOutcome, { kind: 'saved' }>;
    void saver.remove('cakes', 'lemon');
    void saver.menu(cake!, { weightLabel: '' });
    await settle();
    await answer();
    await answer(gone);
    expect(texts()).toEqual(['You deleted Lemon cake. Your change to it isn’t saved.']);
    expect(saver.reports()[0]!.choice).toEqual({ mine: 'Bring it back', theirs: 'Leave it deleted' });
    expect(saver.menuQuestions()).toMatchObject([{ byHer: true, theirs: null }]);
  });

  it('takes a change along when Undo brings it back', async () => {
    const { saver, shown, answer, texts } = asking();
    const { cake } = { cake: shown() };
    void saver.remove('cakes', 'lemon');
    void saver.menu(cake, { weightLabel: '1 kg' });
    void saver.restore('cakes', 'lemon');
    await settle();
    await answer();
    await answer(gone);
    await answer({ kind: 'saved', version: 3, cake: { ...lemon, version: 3 } });
    await answer(saved(4));
    expect(shown()).toMatchObject({ weightLabel: '1 kg', version: 4 });
    expect(texts()).toEqual([]);
  });

  it('asks nothing about what she changed before she deleted it', async () => {
    const { saver, shown, answer, texts, device } = asking();
    void saver.menu(shown(), { weightLabel: '1 kg' });
    void saver.remove('cakes', 'lemon');
    await settle();
    // The other device has deleted it too.
    await answer(gone);
    await answer();
    expect(texts()).toEqual([]);
    expect(device.entries.size).toBe(0);
  });

  it('is asked about when a switch was tapped on, off and on again, whenever the answers come', async () => {
    for (const answers of [[0, 0, 3], [1, 0, 2], [1, 1, 1], [0, 2, 1]]) {
      const { saver, shown, answer } = setup();
      saver.askMenu();
      const cake = shown();
      const outcomes: Promise<SaveOutcome>[] = [];
      for (const [tap, count] of answers.entries()) {
        const from = { ...cake, onMenu: tap % 2 === 1, ...(tap > 0 && { after: shown()?.after }) };
        outcomes.push(saver.menu(from, { onMenu: tap % 2 === 0 }));
        await settle();
        for (let one = 0; one < count && saver.state().kind !== 'idle'; one += 1) await answer(gone);
      }
      while (saver.state().kind !== 'idle') await answer(gone);
      expect(saver.menuQuestions(), answers.join()).toMatchObject([{ theirs: null, fields: { onMenu: true } }]);
    }
  });

  it('is deleted, although an older recipe below it fails', async () => {
    // A copy from before her own weight was saved.
    const { saver, shown, answer, last, texts } = asking();
    void saver.menu(shown(), { weightLabel: '1 kg' });
    await settle();
    await answer(saved(2));
    void saver.cake({ ...lemon, name: 'Lemon tart', weightLabel: 'other', version: 1 });
    void saver.remove('cakes', 'lemon');
    await settle();
    await answer({ kind: 'changed-elsewhere', theirs: { ...lemon, weightLabel: '1 kg', version: 2 } });
    expect(last()).toMatchObject({ late: true, change: { type: 'remove', from: { name: 'Lemon cake', weightLabel: '1 kg', version: 2 } } });
    await answer();
    expect(texts()).toEqual(['Couldn’t save your change to Lemon tart.']);

    // And one that the database refuses, with a weight on top of it.
    const made = asking();
    void made.saver.cake({ ...lemon, name: 'Lemon tart' });
    void made.saver.menu(made.shown(), { weightLabel: '1 kg' });
    void made.saver.remove('cakes', 'lemon');
    await settle();
    await made.fail(refusal());
    await made.answer(saved(2));
    expect(made.last()).toMatchObject({ late: true, change: { type: 'remove', from: { name: 'Lemon cake', weightLabel: '1 kg' } } });
  });

  it('is not deleted when the other device has changed it, unseen, below a change of hers', async () => {
    const { saver, shown, answer, last } = asking();
    void saver.price(shown(), 70);
    void saver.remove('cakes', 'lemon');
    await settle();
    await answer({ kind: 'changed-elsewhere', theirs: { ...lemon, myPrice: 80, version: 2 } });
    expect(last()).toMatchObject({ late: true, change: { type: 'remove', from: { myPrice: 40, version: 1 } } });
  });
});

describe('whose changes', () => {
  it('sends nothing as someone else, and keeps it', async () => {
    const { saver, calls, device } = setup({ owner: async () => false });
    await expect(saver.cake({ ...lemon, myPrice: 48 })).resolves.toMatchObject({ kind: 'waiting' });
    expect(calls).toEqual([]);
    expect(device.entries.size).toBe(1);
  });

  it('does not trust an answer when the account changed during the request', async () => {
    let hers = true;
    const { saver, fail, device, texts } = setup({ owner: async () => hers });
    const result = saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    hers = false;
    await fail(refusal());
    await expect(result).resolves.toMatchObject({ kind: 'waiting' });
    expect(device.entries.size).toBe(1);
    expect(texts()).toEqual([]);
  });

  it('sends nothing more once stopped, and forgets everything when she signs out', async () => {
    const { saver, calls, device, answer } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    void saver.settings(DEFAULT_SETTINGS);
    await settle();
    saver.stop();
    await answer(saved(2));
    expect(calls).toHaveLength(1);
    expect(device.entries.size).toBe(2);
    await saver.discard();
    expect(device.entries.size).toBe(0);
  });

  it('writes nothing back after signing out', async () => {
    const { saver, fail, device } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await Promise.all([saver.discard(), fail(refusal())]);
    await settle();
    expect(device.entries.size).toBe(0);
    expect(device.kept()).toEqual([]);
  });
});

describe('the edges', () => {
  it('has started without waiting for a request that hangs', async () => {
    const { saver, calls, fail } = setup();
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    await fail(offline());
    // This call starts the next try, which never gets an answer.
    await saver.start();
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('still shows and sends when the phone refuses storage, and says it isn’t kept', async () => {
    const device = phone();
    device.refuses.outbox = true;
    const { saver, calls, shown } = setup({ device });
    void saver.cake({ ...lemon, myPrice: 48 });
    await settle();
    expect(shown().myPrice).toBe(48);
    expect(calls).toHaveLength(1);
    expect(saver.state()).toMatchObject({ kind: 'saving', kept: false });
  });

  it('never brings the old value back with a refetch', async () => {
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

  it('tells a refusal from a lost connection', () => {
    expect(explain(refusal())).toBe('Couldn’t save. Nothing was changed.');
    expect(explain({ code: '', message: 'TypeError: Failed to fetch' })).toBe('Not saved yet. Check your connection and try again.');
    expect(explain(null)).toBe('Not saved yet. Check your connection and try again.');
  });
});
