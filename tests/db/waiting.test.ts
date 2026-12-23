// Changes that had to wait, with the real saver and the real database, over a
// connection that fails when told to.
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, inject, it } from 'vitest';
import { answering } from '../../src/data/answers';
import { remove, restore, saveIngredient, saveSettings, trySave } from '../../src/data/changes';
import type { SaveOutcome } from '../../src/data/reports';
import { createSaver } from '../../src/data/saver';
import { sendChange } from '../../src/data/send';
import { loadWorkspace, type Workspace } from '../../src/data/workspace';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient } from '../../src/domain/types';
import { phone } from '../data/phone';
import { createAccount } from '../helpers/accounts';

/** Her phone, and the same account on another device with a good connection. */
async function twoDevices() {
  /** What happens to the next write: it isn't sent, or its reply is lost. */
  let next: 'arrives' | 'is not sent' | 'loses its reply' = 'arrives';
  /** What the other device does just before the next write arrives. */
  let before: (() => Promise<void>) | undefined;
  const patchy = answering(async (input, init) => {
    const fate = init?.method === 'GET' || String(input).includes('/auth/') ? 'arrives' : next;
    if (fate !== 'arrives') next = 'arrives';
    if (fate === 'is not sent') throw new TypeError('Failed to fetch');
    if (init?.method !== 'GET' && before) {
      const first = before;
      before = undefined;
      await first();
    }
    const response = await fetch(input, init);
    if (fate === 'loses its reply') throw new TypeError('Failed to fetch');
    return response;
  });
  const { client: other } = await createAccount(inject('api'), { member: true }, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => patchy(input, init) },
  });
  const flour: Ingredient = {
    id: randomUUID(), legacyId: null, name: 'Flour', price: 0.89, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
  };
  await saveIngredient(other, flour);
  const cake: Cake = {
    ...newCake(randomUUID(), DEFAULT_SETTINGS), name: 'Lemon cake', lines: [{ ingredientId: flour.id, amount: 500, unit: 'g' }],
  };
  await trySave(other, cake);
  const start = await loadWorkspace(other);

  const device = phone();
  const queryClient = new QueryClient();
  queryClient.setQueryData(['w'], start);
  const saver = createSaver(queryClient, ['w'], (...change) => sendChange(other, ...change), {
    outbox: device.outbox, drafts: device.drafts, owner: async () => true,
  });
  saver.setAllowed(true);
  saver.setSending(true);
  await saver.start();

  /** She makes a change that gets no answer. */
  const waits = async (fate: typeof next, change: () => Promise<SaveOutcome>) => {
    next = fate;
    expect(await change()).toMatchObject({ kind: 'waiting' });
  };
  const again = async () => {
    void saver.kick();
    await expect.poll(() => saver.state().kind).toBe('idle');
  };
  return {
    justBefore: (change: () => Promise<void>) => { before = change; },
    client: other as SupabaseClient, saver, flour, cake: start.cakes[0]!, waits, again,
    now: (): Promise<Workspace> => loadWorkspace(other), shown: () => saver.view()!,
    texts: () => saver.reports().map((report) => report.text),
  };
}

describe('a waiting ingredient change', () => {
  it('does not overwrite a newer price from the other device', async () => {
    const { client, saver, flour, waits, again, now, shown, texts } = await twoDevices();
    await waits('is not sent', () => saver.ingredient({ ...flour, price: 0.99 }));
    await saveIngredient(client, { ...flour, price: 1.29 });
    await again();
    expect((await now()).ingredients[0]!.price).toBe(1.29);
    expect(shown().ingredients[0]!.price).toBe(1.29);
    expect(texts()).toEqual([expect.stringMatching(/^The price of Flour is now 1,29\s€, changed on another device\. Yours was 0,99\s€\.$/)]);
    await saver.insist(saver.reports()[0]!.id);
    await expect.poll(async () => (await now()).ingredients[0]!.price).toBe(0.99);
  });

  it('does not overwrite it either when it only waited behind another change', async () => {
    const { client, saver, flour, waits, again, now, texts } = await twoDevices();
    await waits('is not sent', () => saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 }));
    // The settings fail once more, so this one isn't even tried.
    await waits('is not sent', () => saver.ingredient({ ...flour, price: 0.99 }));
    await saveIngredient(client, { ...flour, price: 1.29 });
    await again();
    expect(await now()).toMatchObject({ settings: { hourlyRate: 20 }, ingredients: [{ price: 1.29 }] });
    expect(texts()).toHaveLength(1);
  });

  it('does not overwrite one that is saved between its look and its write', async () => {
    const { client, saver, flour, waits, again, now, justBefore, texts } = await twoDevices();
    await waits('is not sent', () => saver.ingredient({ ...flour, price: 0.99 }));
    justBefore(() => saveIngredient(client, { ...flour, price: 1.29 }));
    await again();
    expect((await now()).ingredients[0]!.price).toBe(1.29);
    expect(texts()).toHaveLength(1);
  });

  it('is written when nothing else happened, and recognised when only its reply was lost', async () => {
    const { saver, flour, waits, again, now, texts } = await twoDevices();
    await waits('is not sent', () => saver.ingredient({ ...flour, price: 0.99 }));
    await again();
    expect((await now()).ingredients[0]!.price).toBe(0.99);
    await waits('loses its reply', () => saver.ingredient({ ...flour, price: 1.09 }));
    await again();
    expect((await now()).ingredients[0]!.price).toBe(1.09);
    expect(texts()).toEqual([]);
  });

  it('adds a new one once', async () => {
    const { saver, flour, waits, again, now, texts } = await twoDevices();
    const butter = { ...flour, id: randomUUID(), name: ' Butter ' };
    const sugar = { ...flour, id: randomUUID(), name: 'Sugar' };
    await waits('is not sent', () => saver.ingredient(butter));
    await again();
    await waits('loses its reply', () => saver.ingredient(sugar));
    await again();
    expect((await now()).ingredients.map((item) => item.name)).toEqual(['Butter', 'Flour', 'Sugar']);
    expect(texts()).toEqual([]);
  });
});

describe('an ingredient, with the value she started from', () => {
  it('never overwrites a price this phone hasn’t heard of, also not with Undo', async () => {
    const { client, saver, flour, now, texts } = await twoDevices();
    const mine = { ...flour, price: 0.99 };
    expect(await saver.ingredient(mine, flour)).toMatchObject({ kind: 'saved' });
    await saveIngredient(client, { ...flour, price: 1.29 });
    expect(await saver.ingredient(flour, mine)).toMatchObject({ kind: 'refused' });
    expect((await now()).ingredients[0]!.price).toBe(1.29);
    expect(texts()).toEqual([expect.stringMatching(/is now 1,29\s€, changed on another device\. Yours was 0,89\s€\.$/)]);
    await saver.insist(saver.reports()[0]!.id);
    await expect.poll(async () => (await now()).ingredients[0]!.price).toBe(0.89);
  });

  it('keeps what the other device changed about the rest', async () => {
    const { client, saver, flour, now, texts } = await twoDevices();
    await saveIngredient(client, { ...flour, name: 'Flour T55', note: 'Mill' });
    expect(await saver.ingredient({ ...flour, price: 0.99 }, flour)).toMatchObject({ kind: 'saved' });
    expect((await now()).ingredients[0]).toMatchObject({ name: 'Flour T55', note: 'Mill', price: 0.99 });
    expect(texts()).toEqual([]);
  });

  it('adds a new one', async () => {
    const { saver, flour, now } = await twoDevices();
    expect(await saver.ingredient({ ...flour, id: randomUUID(), name: 'Butter' }, null)).toMatchObject({ kind: 'saved' });
    expect((await now()).ingredients.map((item) => item.name)).toEqual(['Butter', 'Flour']);
  });
});

describe('her usual costs, with the values she started from', () => {
  it('never go over a rate this phone hasn’t heard of, and keep the rest', async () => {
    const { client, saver, now, texts } = await twoDevices();
    // No row yet, on either side.
    expect(await saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 }, DEFAULT_SETTINGS)).toMatchObject({ kind: 'saved' });
    const start = saver.view()!.settings;
    await saveSettings(client, { ...start, box: 3 });
    expect(await saver.settings({ ...start, energy: 2 }, start)).toMatchObject({ kind: 'saved' });
    expect((await now()).settings).toEqual({ ...DEFAULT_SETTINGS, hourlyRate: 20, box: 3, energy: 2 });
    const seen = saver.view()!.settings;
    await saveSettings(client, { ...seen, hourlyRate: 30 });
    expect(await saver.settings({ ...seen, hourlyRate: 25 }, seen)).toMatchObject({ kind: 'refused' });
    expect((await now()).settings.hourlyRate).toBe(30);
    expect(texts()).toEqual([expect.stringMatching(/^The hourly rate is now 30,00\s€/)]);
    await saver.insist(saver.reports()[0]!.id);
    await expect.poll(async () => (await now()).settings).toEqual({ ...DEFAULT_SETTINGS, hourlyRate: 25, box: 3, energy: 2 });
  });
});

describe('waiting settings', () => {
  it('are written over the ones she saw, and not over newer ones', async () => {
    const { client, saver, waits, again, now, texts } = await twoDevices();
    // No row yet: she saw the usual settings.
    await waits('is not sent', () => saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 20 }));
    await again();
    expect((await now()).settings.hourlyRate).toBe(20);
    await waits('is not sent', () => saver.settings({ ...DEFAULT_SETTINGS, hourlyRate: 25 }));
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 30 });
    await again();
    expect((await now()).settings.hourlyRate).toBe(30);
    expect(texts()).toEqual([expect.stringMatching(/^The hourly rate is now 30,00\s€, changed on another device\. Yours was 25,00\s€\.$/)]);
  });
});

describe('a waiting delete and Undo', () => {
  it('delete the cake she saw, and not one the other device changed since', async () => {
    const { client, saver, cake, waits, again, now, texts } = await twoDevices();
    await waits('is not sent', () => saver.remove('cakes', cake.id));
    await trySave(client, { ...cake, myPrice: 55 });
    await again();
    expect((await now()).cakes).toMatchObject([{ myPrice: 55 }]);
    expect(texts()).toEqual(['Lemon cake was changed on another device, so it wasn’t deleted.']);

    await saver.insist(saver.reports()[0]!.id);
    await expect.poll(async () => (await now()).cakes).toEqual([]);
    await waits('loses its reply', () => saver.restore('cakes', cake.id));
    await again();
    expect((await now()).cakes).toMatchObject([{ myPrice: 55 }]);
  });

  it('delete it when only her own earlier change came in between', async () => {
    const { saver, cake, waits, again, now, texts } = await twoDevices();
    await waits('loses its reply', () => saver.cake({ ...cake, myPrice: 48 }));
    void saver.remove('cakes', cake.id);
    await again();
    expect((await now()).cakes).toEqual([]);
    expect(texts()).toEqual([]);
  });

  it('works for an ingredient too', async () => {
    const { client, saver, flour, waits, again, now, texts } = await twoDevices();
    await waits('is not sent', () => saver.remove('ingredients', flour.id));
    await again();
    expect((await now()).ingredients[0]!.deletedAt).not.toBeNull();
    await waits('is not sent', () => saver.restore('ingredients', flour.id));
    await again();
    expect((await now()).ingredients[0]!.deletedAt).toBeNull();
    await waits('is not sent', () => saver.remove('ingredients', flour.id));
    await saveIngredient(client, { ...flour, price: 1.29 });
    await again();
    expect((await now()).ingredients[0]).toMatchObject({ price: 1.29, deletedAt: null });
    expect(texts()).toEqual(['Flour was changed on another device, so it wasn’t deleted.']);
  });

  it('lets her edit straight after Undo, and not over the other device', async () => {
    const { client, saver, cake, now, shown } = await twoDevices();
    const mine = () => shown().cakes.find((item) => item.id === cake.id)!;
    void saver.remove('cakes', cake.id);
    void saver.restore('cakes', cake.id);
    expect(await saver.cake({ ...mine(), myPrice: 48 })).toMatchObject({ kind: 'saved', cake: { version: 4 } });

    await saver.remove('cakes', cake.id);
    // The other device brings it back and changes it before her Undo arrives.
    await restore(client, 'cakes', cake.id);
    const theirs = (await now()).cakes[0]!;
    await trySave(client, { ...theirs, myPrice: 60 });
    void saver.restore('cakes', cake.id);
    expect(await saver.cake({ ...mine(), description: 'Hers' })).toMatchObject({ kind: 'changed-elsewhere', theirs: { myPrice: 60 } });
  });
});

describe('her price on a cake deleted elsewhere', () => {
  it('is brought back and saved, also when the connection fails in between', async () => {
    const { client, saver, cake, waits, again, now, texts } = await twoDevices();
    await remove(client, 'cakes', cake.id);
    saver.askPrices();
    const problem = await saver.price(cake, 48);
    if (problem.kind !== 'changed-elsewhere') throw new Error(problem.kind);
    expect(problem.theirs).toBeNull();
    await waits('is not sent', () => saver.keepMine(problem.mine, problem.theirs));
    await again();
    expect((await now()).cakes).toMatchObject([{ id: cake.id, myPrice: 48 }]);
    expect(texts()).toEqual([]);
  });
});

describe('a price', () => {
  const other = { description: 'From the other device' };

  it('goes over what the other device changed about the rest, also after a wait', async () => {
    const { client, saver, cake, waits, again, now, texts } = await twoDevices();
    await waits('is not sent', () => saver.price(cake, 48));
    await waits('is not sent', () => saver.price(saver.view()!.cakes[0]!, 50));
    await trySave(client, { ...cake, ...other });
    await again();
    expect((await now()).cakes).toMatchObject([{ ...other, myPrice: 50 }]);
    expect(texts()).toEqual([]);
  });

  it('is asked about when the other device changed it too, and Undo is no exception', async () => {
    const { client, saver, cake, now } = await twoDevices();
    saver.askPrices();
    const first = await saver.price(cake, 48);
    if (first.kind !== 'saved') throw new Error(first.kind);
    // Not loaded here yet.
    await trySave(client, { ...first.cake!, ...other, myPrice: 70 });
    expect(await saver.price(first.cake!, cake.myPrice)).toMatchObject({ kind: 'changed-elsewhere' });
    expect((await now()).cakes).toMatchObject([{ myPrice: 70 }]);
    const [question] = saver.questions();
    expect(question).toMatchObject({ mine: { ...other, myPrice: null }, theirs: { myPrice: 70 } });
    expect(await saver.keepMine(question!.mine, question!.theirs)).toMatchObject({ kind: 'saved' });
    expect((await now()).cakes).toMatchObject([{ ...other, myPrice: null }]);
    expect(saver.questions()).toEqual([]);
  });

  it('brings back their cake, not this phone’s, when it was changed and then deleted there', async () => {
    const { client, saver, cake, now } = await twoDevices();
    saver.askPrices();
    await trySave(client, { ...cake, ...other });
    await remove(client, 'cakes', cake.id);
    expect(await saver.price(cake, 48)).toMatchObject({ kind: 'changed-elsewhere', theirs: null });
    expect(await saver.keepMine(saver.questions()[0]!.mine, null)).toMatchObject({ kind: 'saved', cake: { ...other, myPrice: 48 } });
    expect((await now()).cakes).toMatchObject([{ ...other, myPrice: 48 }]);
  });

  it('is asked about, and the switches tapped after it are saved', async () => {
    const { client, saver, cake, waits, again, now, texts } = await twoDevices();
    saver.askPrices();
    await waits('is not sent', () => saver.price(cake, 70));
    await trySave(client, { ...cake, ...other, myPrice: 80 });
    for (const onMenu of [true, false, true]) await waits('is not sent', () => saver.menu(saver.view()!.cakes[0]!, { onMenu }));
    await waits('is not sent', () => saver.menu(saver.view()!.cakes[0]!, { weightLabel: ' 1,2 kg ' }));
    await again();
    expect((await now()).cakes).toMatchObject([{ ...other, myPrice: 80, onMenu: true, weightLabel: '1,2 kg' }]);
    expect(saver.questions()).toMatchObject([{ mine: { myPrice: 70 }, theirs: { myPrice: 80 } }]);
    expect(texts()).toEqual([]);
  });

  it('comes back with everything else she changed, after one question, when the cake was deleted there', async () => {
    const { client, saver, cake, waits, again, now, texts } = await twoDevices();
    saver.askPrices();
    saver.askMenu();
    await waits('is not sent', () => saver.menu(cake, { weightLabel: '1,2 kg' }));
    await waits('is not sent', () => saver.price(saver.view()!.cakes[0]!, 70));
    await trySave(client, { ...cake, ...other });
    await remove(client, 'cakes', cake.id);
    await again();
    expect(saver.menuQuestions()).toEqual([]);
    expect(saver.questions()).toHaveLength(1);
    expect(await saver.keepMine(saver.questions()[0]!.mine, null)).toMatchObject({ kind: 'saved' });
    expect((await now()).cakes).toMatchObject([{ ...other, myPrice: 70, weightLabel: '1,2 kg' }]);
    expect(saver.questions()).toEqual([]);
    expect(texts()).toEqual([]);
  });

  it('that she takes back after deleting the cake blames nobody else, and a recipe below her delete doesn’t either', async () => {
    const { saver, cake, again, waits, now, texts } = await twoDevices();
    const first = await saver.menu(cake, { weightLabel: '1 kg' });
    if (first.kind !== 'saved') throw new Error(first.kind);
    // A copy of which nobody knows any more what it was made from, as after a restart.
    await waits('is not sent', () => saver.cake({ ...cake, name: 'Lemon tart', version: 99 }));
    await waits('is not sent', () => saver.remove('cakes', cake.id));
    await again();
    expect((await now()).cakes).toEqual([]);
    expect(texts()).toEqual(['Couldn’t save your change to Lemon tart.']);
    await saver.menu(first.cake!, { weightLabel: '' });
    expect(texts()).toContain('You deleted Lemon cake. Your change to it isn’t saved.');
  });

  it('leaves a later switch, made on the old cake, to a question instead of overwriting', async () => {
    const { client, saver, cake, waits, again, now, texts } = await twoDevices();
    await waits('is not sent', () => saver.price(cake, 48));
    await waits('is not sent', () => saver.cake({ ...saver.view()!.cakes[0]!, onMenu: true }));
    await trySave(client, { ...cake, ...other });
    await again();
    expect((await now()).cakes).toMatchObject([{ ...other, myPrice: 48, onMenu: false }]);
    expect(texts()).toEqual(['Couldn’t save your change to Lemon cake.']);
  });
});
