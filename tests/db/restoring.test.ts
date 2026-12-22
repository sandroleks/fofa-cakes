// The test that matters most: what she saves as a copy comes back, all of it.
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { remove, saveIngredient, saveSettings, trySave } from '../../src/data/changes';
import { loadWorkspace, type Workspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS } from '../../src/domain/types';
import { copyOf as withProblems, readCopy, type Copy } from '../../src/import/backup';
import { parseLegacy } from '../../src/import/legacy';
import { moveToAccount, sendImport } from '../../src/import/move';
import { NoAnswerError, NotEmptyError, RefusedError, restorer, unfinished, type Begun, type Memory } from '../../src/import/restore';
import { messyJson, sampleJson } from '../helpers/fixtures';
import { newAccount } from './accounts';

/** Everything she can see, without the ids and versions, which are new in another account. */
function whatSheSees({ settings, ingredients, cakes }: Workspace) {
  const byId = new Map(ingredients.map((item) => [item.id, item]));
  const bare = ({ id: _id, legacyId: _legacyId, deletedAt, ...rest }: Workspace['ingredients'][number]) => ({ ...rest, deleted: deletedAt !== null });
  const used = new Set(cakes.flatMap((cake) => cake.lines.map((line) => line.ingredientId)));
  return {
    settings,
    ingredients: ingredients.filter((item) => item.deletedAt === null || used.has(item.id)).map(bare)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    cakes: cakes.map(({ id: _id, legacyId: _legacyId, version: _version, ...cake }) => {
      const cost = costCake(cake, (id) => byId.get(id), settings);
      return {
        ...cake,
        lines: cake.lines.map(({ ingredientId, ...line }) => ({ ...line, ingredient: ingredientId === null ? null : bare(byId.get(ingredientId)!) })),
        cost: { ...cost, lines: cost.lines.map((line) => [line.cost, line.problem]), problems: cost.problems.length },
      };
    }),
  };
}

const ingredient = (name: string, price: number) => ({
  id: randomUUID(), legacyId: null, name, price, amount: 250, unit: 'g' as const, note: '', checkedOn: '2026-12-01', deletedAt: null,
});

/** Old data, odd data, things made in the app, an ingredient that was deleted, and costs of her own. */
async function fill(client: SupabaseClient): Promise<Workspace> {
  await moveToAccount(client, parseLegacy(sampleJson));
  await moveToAccount(client, parseLegacy(messyJson));
  await saveSettings(client, { hourlyRate: 13.37, box: 2.1, energy: 1.05, delivery: 3, markup: 72.5, menuTitle: 'Bolos da Oksana 🍰' });
  const butter = ingredient('Manteiga', 2.49);
  const old = ingredient('Manteiga', 1.99);
  await saveIngredient(client, butter);
  await saveIngredient(client, old);
  await trySave(client, {
    ...newCake(randomUUID(), DEFAULT_SETTINGS), name: 'Торт “Наполеон”', tinCm: null, description: 'Très fin, “à l’ancienne” 🥮', weightLabel: '≈ 1,5 kg',
    onMenu: true, myPrice: 0.1 + 0.2, labourHours: 1.75,
    lines: [{ ingredientId: butter.id, amount: 896.2962962962963, unit: 'g' }, { ingredientId: old.id, amount: 0.01493827160493827, unit: 'kg' },
      { ingredientId: butter.id, amount: 3, unit: 'piece' }],
  });
  await remove(client, 'ingredients', old.id);
  return loadWorkspace(client);
}

const AT = '2026-12-22T10:00:00.000Z';
const copied = async (workspace: Workspace): Promise<Copy> => {
  const { text, problems } = await withProblems(workspace, AT);
  expect(problems).toEqual([]);
  return readCopy(text);
};

/** What the phone keeps of a restore until it is finished. A restart leaves it alone. */
function phone(): Memory & { begun: Begun | null } {
  const memory = {
    begun: null as Begun | null,
    get: async () => memory.begun,
    put: async (begun: Begun) => { memory.begun = structuredClone(begun); },
    clear: async () => { memory.begun = null; },
  };
  return memory;
}

/** From now on, requests that `which` picks go wrong: they never arrive, or their answer gets lost. */
function connection(client: SupabaseClient) {
  const rest = (client as unknown as { rest: { fetch: typeof fetch } }).rest;
  const real = rest.fetch;
  return {
    breaks(which: (url: string, method: string) => boolean, arrives: boolean) {
      rest.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        if (!which(String(input), init?.method ?? 'GET')) return real(input, init);
        if (arrives) await real(input, init);
        throw new TypeError('Failed to fetch');
      }) as typeof fetch;
    },
    works() { rest.fetch = real; },
  };
}
const isImport = (url: string) => url.includes('/rpc/import_legacy');

async function deleteEverything(client: SupabaseClient) {
  const { cakes, ingredients } = await loadWorkspace(client);
  for (const { id } of cakes) await remove(client, 'cakes', id);
  for (const item of ingredients) if (item.deletedAt === null) await remove(client, 'ingredients', item.id);
}

describe('a copy', () => {
  it('comes back in a second, empty account: every cake, ingredient, cost and price', async () => {
    const before = await fill(await newAccount({ member: true }));
    expect(before.cakes.length).toBe(8);
    const second = await newAccount({ member: true });
    // She has looked at her usual costs there already.
    await saveSettings(second, { ...DEFAULT_SETTINGS, hourlyRate: 99 });
    const memory = phone();
    const report = await restorer(second, await copied(before), memory)();
    expect(report).toMatchObject({ cakes: 8, problems: [] });
    expect(memory.begun).toBeNull();
    const after = await loadWorkspace(second);
    expect(whatSheSees(after)).toEqual(whatSheSees(before));
    expect(after.ingredients.filter((item) => item.deletedAt !== null).map((item) => item.price)).toEqual([1.99]);

    // And a copy of that is the same again.
    const third = await newAccount({ member: true });
    await restorer(third, await copied(after), phone())();
    expect(whatSheSees(await loadWorkspace(third))).toEqual(whatSheSees(before));
  });

  it('comes back in the same account once she has deleted everything there', async () => {
    const client = await newAccount({ member: true });
    const before = await fill(client);
    const copy = await copied(before);
    for (let time = 0; time < 2; time += 1) {
      await deleteEverything(client);
      expect((await restorer(client, copy, phone())()).problems).toEqual([]);
      expect(whatSheSees(await loadWorkspace(client))).toEqual(whatSheSees(before));
    }
  });

  it('is refused by an account that has something already, and changes nothing there', async () => {
    const client = await newAccount({ member: true });
    await saveIngredient(client, ingredient('Flour', 1));
    const before = await loadWorkspace(client);
    await expect(restorer(client, await readCopy(sampleJson), phone())()).rejects.toThrow(NotEmptyError);
    expect(await loadWorkspace(client)).toEqual(before);
  });

  it('is refused by the database without a trace: her usual costs are as they were', async () => {
    const client = await newAccount({ member: true });
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 99 });
    const copy = await readCopy(sampleJson);
    const memory = phone();
    copy.data.cakes[0]!.markup = -1; // what the database never takes
    await expect(restorer(client, copy, memory)()).rejects.toThrow(RefusedError);
    expect((await loadWorkspace(client)).settings.hourlyRate).toBe(99);
    expect(memory.begun).toBeNull();
  });
});

describe('a restore that is interrupted', () => {
  const steps: [string, (url: string, method: string) => boolean][] = [
    ['the import', isImport],
    ['hiding what she had deleted', (url, method) => method === 'PATCH' && url.includes('/ingredients')],
    ['reading it all back', (url, method) => method === 'GET' && url.includes('/cakes') && url.includes('cake_ingredients')],
  ];
  it.each(steps)('never says that it failed when only the answer got lost: %s', async (_, which) => {
    const before = await fill(await newAccount({ member: true }));
    const copy = await copied(before);
    const client = await newAccount({ member: true });
    const memory = phone();
    const net = connection(client);
    // From the import on: what comes before it isn't meant.
    let sent = false;
    net.breaks((url, method) => { sent ||= isImport(url); return sent && which(url, method); }, true);
    await expect(restorer(client, copy, memory)()).rejects.toThrow(NoAnswerError);
    net.works();

    // The app was closed. At the next start it is finished, without the file.
    const left = await unfinished(client, memory);
    expect(left?.arrived).toBe(true);
    const report = await restorer(client, left!.copy, memory)();
    expect(report).toMatchObject({ cakes: 8, problems: [] });
    expect(whatSheSees(await loadWorkspace(client))).toEqual(whatSheSees(before));
    expect(await unfinished(client, memory)).toBeNull();
  }, 30_000);

  it('knows when nothing arrived, and can begin again', async () => {
    const before = await fill(await newAccount({ member: true }));
    const client = await newAccount({ member: true });
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, false);
    await expect(restorer(client, await copied(before), memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    const left = await unfinished(client, memory);
    expect(left?.arrived).toBe(false);
    expect((await restorer(client, left!.copy, memory)()).problems).toEqual([]);
    expect(whatSheSees(await loadWorkspace(client))).toEqual(whatSheSees(before));
  });

  it('is finished when she chooses the same file again, also on another phone', async () => {
    const before = await fill(await newAccount({ member: true }));
    const copy = await copied(before);
    const client = await newAccount({ member: true });
    const net = connection(client);
    net.breaks(isImport, true);
    await expect(restorer(client, copy, phone())()).rejects.toThrow(NoAnswerError);
    net.works();
    expect((await restorer(client, copy, phone())()).problems).toEqual([]);
    expect(whatSheSees(await loadWorkspace(client))).toEqual(whatSheSees(before));
  });

  it('is finished in an account where she had deleted the same things before', async () => {
    const client = await newAccount({ member: true });
    const before = await fill(client);
    const copy = await copied(before);
    await deleteEverything(client);
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, true);
    await expect(restorer(client, copy, memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    expect((await restorer(client, copy, memory)()).problems).toEqual([]);
    expect(whatSheSees(await loadWorkspace(client))).toEqual(whatSheSees(before));
  });

  it('says what differs when it was changed since, and never that all is well', async () => {
    const client = await newAccount({ member: true });
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, true);
    await expect(restorer(client, await readCopy(sampleJson), memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    await client.from('cakes').update({ my_price: 1 }).eq('name', 'Basque cheesecake');
    const left = await unfinished(client, memory);
    expect((await restorer(client, left!.copy, memory)()).problems).toEqual([
      'Basque cheesecake is different: price.', 'Basque cheesecake doesn\'t cost the same as before.',
    ]);
  });

  it('never mixes with what she added meanwhile on another device', async () => {
    const client = await newAccount({ member: true });
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, false);
    await expect(restorer(client, await readCopy(sampleJson), memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    await saveIngredient(client, ingredient('Flour', 1));
    expect(await unfinished(client, memory)).toBeNull();
    await expect(restorer(client, await readCopy(sampleJson), memory)()).rejects.toThrow(NotEmptyError);
    expect((await loadWorkspace(client)).cakes).toEqual([]);
  });

  it('puts her old costs back while nothing has arrived, and takes the new ones once it has', async () => {
    const before = await fill(await newAccount({ member: true }));
    const client = await newAccount({ member: true });
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 99 });
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, false);
    await expect(restorer(client, await copied(before), memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    expect((await unfinished(client, memory))?.arrived).toBe(false);
    expect((await loadWorkspace(client)).settings.hourlyRate).toBe(99);
    // The import was only slow, and arrives after all.
    const { sent } = memory.begun!;
    await sendImport(client, sent.data);
    const left = await unfinished(client, memory);
    expect(left?.arrived).toBe(true);
    expect((await restorer(client, left!.copy, memory)()).problems).toEqual([]);
    expect(whatSheSees(await loadWorkspace(client))).toEqual(whatSheSees(before));
  });

  it('puts them back too when she has gone on without the copy', async () => {
    const client = await newAccount({ member: true });
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 99 });
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, false);
    await expect(restorer(client, await readCopy(sampleJson), memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    await saveIngredient(client, ingredient('Flour', 1));
    expect(await unfinished(client, memory)).toBeNull();
    expect((await loadWorkspace(client)).settings.hourlyRate).toBe(99);
    expect(memory.begun).toBeNull();
  });
});

describe('what stands between her and a false “everything is back”', () => {
  it('an ingredient that should be hidden again and isn’t', async () => {
    const copy = await copied(await fill(await newAccount({ member: true })));
    const client = await newAccount({ member: true });
    const rest = (client as unknown as { rest: { fetch: typeof fetch } }).rest;
    const real = rest.fetch;
    // The database says yes, and does nothing.
    rest.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => (init?.method === 'PATCH' && String(input).includes('/ingredients')
      ? new Response(null, { status: 204 }) : real(input, init))) as typeof fetch;
    expect((await restorer(client, copy, phone())()).problems).toEqual(['Manteiga is in your pantry again. You had deleted it.']);
  });

  it('something else in the account, beside all that is in the copy', async () => {
    const copy = await readCopy(sampleJson);
    for (const add of [
      (client: SupabaseClient) => saveIngredient(client, ingredient('Rye', 1)),
      (client: SupabaseClient) => trySave(client, { ...newCake(randomUUID(), DEFAULT_SETTINGS), name: 'Another' }),
    ]) {
      const client = await newAccount({ member: true });
      await moveToAccount(client, copy.data);
      await add(client);
      // Without the memory of having begun, this is just an account with cakes of its own.
      await expect(restorer(client, copy, phone())()).rejects.toThrow(NotEmptyError);
    }
  });

  it('something else that came in between is named', async () => {
    const client = await newAccount({ member: true });
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, true);
    await expect(restorer(client, await readCopy(sampleJson), memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    await saveIngredient(client, ingredient('Rye', 1));
    expect((await restorer(client, await readCopy(sampleJson), memory)()).problems).toEqual(['Rye is in your account too. It isn’t in the copy.']);
  });

  it('another file that is chosen while this one isn’t finished', async () => {
    const client = await newAccount({ member: true });
    const memory = phone();
    const net = connection(client);
    net.breaks(isImport, true);
    await expect(restorer(client, await readCopy(sampleJson), memory)()).rejects.toThrow(NoAnswerError);
    net.works();
    const other = await copied(await fill(await newAccount({ member: true })));
    await expect(restorer(client, other, memory)()).rejects.toThrow(NotEmptyError);
    // The first one is still remembered, and finished as itself.
    expect((await unfinished(client, memory))?.copy.data.cakes).toHaveLength(1);
  });
});
