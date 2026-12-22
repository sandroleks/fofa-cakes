// Two devices change one ingredient, or her usual costs, at random, over a connection that fails at random,
// with restarts in between. Whatever happens: nothing of hers may vanish without a
// question, and nothing of the other device may be overwritten that she hadn't seen.
import { QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import type { Result } from '../../src/data/changes';
import type { Change } from '../../src/data/layers';
import { createSaver } from '../../src/data/saver';
import type { Workspace } from '../../src/data/workspace';
import { DEFAULT_SETTINGS, type Ingredient, type Settings } from '../../src/domain/types';
import { phone } from './phone';

type Row = Record<string, unknown>;
interface Kind {
  start: Row;
  /** What belongs together: a price says nothing without its package. */
  parts: string[][];
  change(row: Row, part: number, next: number, second: boolean): Row;
}
const KINDS: Record<'ingredient' | 'settings', Kind> = {
  ingredient: {
    start: { id: 'flour', legacyId: null, name: 'Flour', price: 0.5, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null },
    parts: [['name'], ['note'], ['price', 'amount', 'unit']],
    change: (row, part, next, second) => (part === 0 ? { ...row, name: `Flour ${next}` } : part === 1 ? { ...row, note: `Shop ${next}` }
      : second ? { ...row, price: next } : { ...row, amount: next }),
  },
  settings: {
    start: { ...DEFAULT_SETTINGS },
    parts: [['hourlyRate'], ['box'], ['menuTitle']],
    change: (row, part, next) => (part === 0 ? { ...row, hourlyRate: 100 + next } : part === 1 ? { ...row, box: 100 + next }
      : { ...row, menuTitle: `Menu ${next}` }),
  },
};

/** Always the same numbers for the same seed. */
function dice(seed: number) {
  let state = seed * 2654435761 % 4294967296;
  return (sides: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * sides);
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

async function play(kind: 'ingredient' | 'settings', seed: number) {
  const { start, parts: PARTS, change: changed } = KINDS[kind];
  const valueOf = (item: Row, part: number) => JSON.stringify(PARTS[part]!.map((key) => item[key]));
  const equal = (a: Row, b: Row) => PARTS.every((_part, index) => valueOf(a, index) === valueOf(b, index));
  /** The part of the workspace that is played with, and back. */
  const rowIn = (all: Workspace) => (kind === 'ingredient' ? all.ingredients[0]! : all.settings) as unknown as Row;
  const workspaceOf = (row: Row): Workspace => ({
    settings: kind === 'settings' ? { ...row } as unknown as Settings : DEFAULT_SETTINGS,
    ingredients: kind === 'ingredient' ? [{ ...row } as unknown as Ingredient] : [], cakes: [],
  });
  const roll = dice(seed);
  const log: string[] = [];
  let count = 0;
  const change = (row: Row): Row => changed(row, roll(3), count += 1, roll(2) === 1);

  let row = start;
  let bad = 0;
  const lost: string[] = [];
  /** For each part: her last value, whether it was stored, and what she had seen when she changed it. */
  const hers = PARTS.map(() => ({ value: '', arrived: true, seen: new Set<string>() }));
  const theirs = PARTS.map(() => new Set<string>());
  const write = (item: Row) => {
    PARTS.forEach((_part, index) => {
      const [old, now] = [valueOf(row, index), valueOf(item, index)];
      const mine = hers[index]!;
      if (old !== now && theirs[index]!.has(old) && !mine.seen.has(old)) lost.push(`overwrote ${old} with ${now}`);
      if (now === mine.value) mine.arrived = true;
    });
    row = { ...item };
  };
  const send = async (sent: Change, late: boolean): Promise<Result> => {
    const { from, ...made } = sent as Extract<Change, { type: 'ingredient' | 'settings' }>;
    const item = (made.type === 'ingredient' ? made.item : made.settings) as unknown as Row;
    const fate = roll(100) < bad ? roll(2) : 2;
    if (fate === 0) throw new TypeError('Failed to fetch');
    if (!late) throw new Error('This would not have been compared.');
    if (!equal(row, item)) {
      if (!equal(row, from as unknown as Row)) return { kind: 'changed-elsewhere', theirs: { ...row } as unknown as Ingredient | Settings };
      write(item);
    }
    if (fate === 1) throw new TypeError('The reply was lost');
    return { kind: 'saved' };
  };

  const device = phone();
  const open = () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData<Workspace>(['w'], workspaceOf(row));
    const saver = createSaver(queryClient, ['w'], send, { outbox: device.outbox, drafts: device.drafts, owner: async () => true });
    saver.setAllowed(true);
    saver.setSending(true);
    void saver.start();
    return { saver, refresh: () => queryClient.setQueryData<Workspace>(['w'], workspaceOf(row)) };
  };
  let app = open();
  /** She changed something in the first moment after a start, when an older change of hers wasn't read yet. */
  let [ready, early] = [true, false];
  for (let step = 0; step < 9; step += 1) {
    bad = roll(3) * 40;
    const what = roll(10);
    if (what < 5) {
      const from = rowIn(app.saver.view()!);
      // Now and then the same thing twice, or nothing at all.
      const item = roll(6) ? change(from) : from;
      PARTS.forEach((_part, index) => {
        const mine = hers[index]!;
        mine.seen.add(valueOf(from, index));
        if (valueOf(item, index) !== valueOf(from, index)) Object.assign(mine, { value: valueOf(item, index), arrived: false });
      });
      if (!ready) early = true;
      log.push(`she: ${valueOf(from, 0)}${valueOf(from, 1)}${valueOf(from, 2)} -> ${valueOf(item, 0)}${valueOf(item, 1)}${valueOf(item, 2)}`);
      if (kind === 'ingredient') void app.saver.ingredient(item as unknown as Ingredient, from as unknown as Ingredient);
      else void app.saver.settings(item as unknown as Settings, from as unknown as Settings);
    } else if (what < 8) {
      row = change(row);
      PARTS.forEach((_part, index) => theirs[index]!.add(valueOf(row, index)));
      log.push(`other: ${valueOf(row, 0)}${valueOf(row, 1)}${valueOf(row, 2)}`);
      if (roll(2)) app.refresh();
    } else if (what === 8) {
      log.push('restart');
      app.saver.stop();
      device.closeTab();
      // No start is quicker than this. Changes are told apart by their time.
      await new Promise((resolve) => setTimeout(resolve, 12));
      app = open();
      ready = false;
    }
    if (roll(3)) {
      await settle();
      ready = true;
    }
  }
  bad = 0;
  for (let tries = 0; tries < 6; tries += 1) {
    await settle();
    await app.saver.kick();
  }
  await settle();

  const asked = [...device.entries.values()].filter(({ failed }) => failed).map(({ change: made }) => (made.type === 'ingredient' ? made.item : (made as { settings: Settings }).settings) as unknown as Row);
  PARTS.forEach((_part, index) => {
    const { value, arrived } = hers[index]!;
    if (!arrived && !asked.some((item) => valueOf(item, index) === value)) lost.push(`${value} is gone without a word`);
  });
  const reports = app.saver.reports();
  if (reports.length !== asked.length) lost.push('A question isn’t shown');
  // Then it can look as if someone else had changed it, and asking is right.
  if (!early && reports.length > 0 && theirs.every((values) => values.size === 0)) lost.push('Asked although nobody else changed anything');
  if (app.saver.state().kind !== 'idle') lost.push('Still waiting');
  return { seed, lost, log, questions: reports.length };
}

it.each(['ingredient', 'settings'] as const)('%s: loses nothing of hers, overwrites nothing unseen, and asks only when both changed something', async (kind) => {
  const games = await Promise.all(Array.from({ length: Number(process.env.GAMES ?? 300) }, (_, seed) => play(kind, seed + 1)));
  expect(games.filter(({ lost }) => lost.length > 0)).toEqual([]);
  // The games are worth something: many end with a question, and many without.
  expect(games.filter(({ questions }) => questions > 0).length).toBeGreaterThan(games.length / 20);
  expect(games.filter(({ questions }) => questions === 0).length).toBeGreaterThan(games.length / 20);
});
