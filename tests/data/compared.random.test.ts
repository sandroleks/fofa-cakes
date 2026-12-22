// Two devices change one ingredient, or her usual costs, at random. She uses Undo, forms
// that stay open, "Use mine" and "Keep theirs"; the connection goes and loses replies, and
// the app restarts. Whatever happens: nothing of hers may vanish without a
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
    // The day she checked goes with it.
    parts: [['name'], ['note'], ['price', 'amount', 'unit', 'checkedOn']],
    change: (row, part, next, second) => (part === 0 ? { ...row, name: `Flour ${next}` } : part === 1 ? { ...row, note: `Shop ${next}` }
      : { ...row, ...(second ? { price: next } : { amount: next }), checkedOn: `day ${next}` }),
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
  const itemOf = (made: Change) => (made.type === 'ingredient' ? made.item : (made as { settings: Settings }).settings) as unknown as Row;
  const roll = dice(seed);
  const log: string[] = [];
  /** So that no number is one that is there already. */
  let count = 10;
  const change = (row: Row): Row => changed(row, roll(3), count += 1, roll(2) === 1);

  let row = start;
  let bad = 0;
  const lost: string[] = [];
  const parts = PARTS.map((_part, index) => index);
  /**
   * For each part: her last value, whether she still wants it, the one she took back
   * with Undo, and which values she had in front of her.
   */
  const hers = parts.map(() => ({ value: '', wants: false, stored: true, back: '', seen: new Set<string>() }));
  const theirs = parts.map(() => new Set<string>());
  /** Single fields that the other device has set. */
  const theirFields = new Set<string>();
  /** Everything that was ever stored. */
  const past = parts.map((index) => new Set([valueOf(row, index)]));
  /** What she wants is stored, whoever stored it. What happens to it later is no longer about her change. */
  const isThere = () => parts.forEach((index) => {
    past[index]!.add(valueOf(row, index));
    if (hers[index]!.value === valueOf(row, index)) Object.assign(hers[index]!, { wants: false, stored: true });
  });
  const write = (item: Row) => {
    for (const index of parts) {
      const [old, now] = [valueOf(row, index), valueOf(item, index)];
      const mine = hers[index]!;
      if (old !== now && theirs[index]!.has(old) && !mine.seen.has(old)) lost.push(`overwrote ${old} with ${now}`);
    }
    row = { ...item };
    isThere();
  };
  const send = async (sent: Change, late: boolean): Promise<Result> => {
    const item = itemOf(sent);
    const from = (sent as { from: unknown }).from as Row;
    const fate = roll(100) < bad ? roll(2) : 2;
    if (fate === 0) throw new TypeError('Failed to fetch');
    if (!late) throw new Error('This would not have been compared.');
    if (!equal(row, item)) {
      if (!equal(row, from)) return { kind: 'changed-elsewhere', theirs: { ...row } as unknown as Ingredient | Settings };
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
    return { saver, base: () => rowIn(queryClient.getQueryData<Workspace>(['w'])!), refresh: () => queryClient.setQueryData<Workspace>(['w'], workspaceOf(row)) };
  };
  let app = open();
  /** She changed something in the first moment after a start, when an older change of hers wasn't read yet. */
  let [ready, early] = [true, false];
  const settled = async () => {
    await settle();
    ready = true;
  };
  const text = (item: Row) => parts.map((index) => valueOf(item, index)).join('');

  /** A form that stays open: what she saw when she opened it, and what she has typed there. */
  let form: { from: Row; mine: Row } | null = null;
  let last: { item: Row; from: Row } | null = null;
  const save = (how: string, item: Row, from: Row, undo = false) => {
    if (!ready) early = true;
    const [shown, base] = [rowIn(app.saver.view()!), app.base()];
    for (const index of parts) {
      const mine = hers[index]!;
      const [value, before] = [valueOf(item, index), valueOf(from, index)];
      mine.seen.add(before);
      if (value === before) continue;
      mine.seen.add(value);
      // Saying the same again is no new wish, nor is saying what she sees there.
      if (value === mine.value && !undo) continue;
      // Going back to what was stored, before hers is, is taking it back too.
      const back = undo || (past[index]!.has(value) && (!mine.stored || valueOf(shown, index) !== valueOf(base, index)));
      Object.assign(mine, { value, wants: !back && value !== valueOf(shown, index), stored: false, back: undo ? before : '' });
    }
    log.push(`${how}: ${text(from)} -> ${text(item)}`);
    isThere();
    last = undo ? null : { item, from };
    if (kind === 'ingredient') void app.saver.ingredient(item as unknown as Ingredient, from as unknown as Ingredient);
    else void app.saver.settings(item as unknown as Settings, from as unknown as Settings);
  };
  /** The open questions, and in which parts hers differs from theirs. */
  const questions = () => [...device.entries.values()].flatMap(({ id, change: made, failed }) => {
    if (failed?.kind !== 'changed-elsewhere') return [];
    const [item, other] = [itemOf(made), failed.theirs as unknown as Row];
    return [{ id, item, other, about: parts.filter((index) => valueOf(item, index) !== valueOf(other, index)) }];
  });

  for (let step = 0; step < 11; step += 1) {
    bad = roll(3) * 40;
    const what = roll(16);
    if (what < 5) {
      const from = rowIn(app.saver.view()!);
      // Now and then the same thing twice, or nothing at all.
      const item = roll(6) ? change(from) : from;
      if (!form || roll(2)) form = { from, mine: item };
      save('she', item, from);
    } else if (what < 8 && form) {
      // Everything she has typed there, or only the last field.
      const item = change(roll(2) ? form.mine : form.from);
      form.mine = item;
      save('old form', item, form.from);
    } else if (what === 8 && last) {
      const { item, from }: { item: Row; from: Row } = last;
      save('Undo', from, item, true);
    } else if (what < 12) {
      const [index, before] = [roll(3), row];
      row = change(row);
      // Sometimes just what she wants, or what was there at the start.
      if (roll(4) === 0 && hers[index]!.value) row = { ...before, ...Object.fromEntries((JSON.parse(hers[index]!.value) as unknown[]).map((value, at) => [PARTS[index]![at], value])) };
      for (const part of parts) if (valueOf(row, part) !== valueOf(before, part)) theirs[part]!.add(valueOf(row, part));
      for (const key of PARTS.flat()) if (row[key] !== before[key]) theirFields.add(`${key} ${String(row[key])}`);
      isThere();
      log.push(`other: ${text(row)}`);
      if (roll(2)) app.refresh();
    } else if (what === 12) {
      log.push('restart');
      app.saver.stop();
      device.closeTab();
      // No start is quicker than this. Changes are told apart by their time.
      await new Promise((resolve) => setTimeout(resolve, 12));
      app = open();
      [ready, form, last] = [false, null, null];
    } else if (what === 13) {
      const sending = roll(2) === 1;
      log.push(sending ? 'online' : 'offline');
      app.saver.setSending(sending, !sending);
    } else {
      await settled();
      const all = questions();
      const chosen = all[roll(all.length || 1)];
      if (chosen && app.saver.reports().some(({ id }) => id === chosen.id)) {
        const keep = what === 14;
        log.push(`${keep ? 'Use mine' : 'Keep theirs'}: ${chosen.about.map((index) => valueOf(chosen.item, index)).join('')}`);
        for (const index of chosen.about) {
          const [mine, value] = [hers[index]!, valueOf(chosen.item, index)];
          mine.seen.add(valueOf(chosen.other, index));
          if (keep) Object.assign(mine, { value, wants: value !== valueOf(rowIn(app.saver.view()!), index), stored: false, back: '' });
          else if (mine.value === value) Object.assign(mine, { value: '', wants: false, back: '' });
        }
        last = null;
        void (keep ? app.saver.insist(chosen.id) : app.saver.dismiss(chosen.id));
      }
    }
    if (roll(3)) await settled();
  }
  bad = 0;
  app.saver.setSending(true);
  for (let tries = 0; tries < 6; tries += 1) {
    await settle();
    await app.saver.kick();
  }
  await settle();

  const asked = questions();
  for (const index of parts) {
    const { value, wants, back } = hers[index]!;
    const stored = valueOf(row, index);
    const about = asked.filter((one) => one.about.includes(index)).map(({ item }) => valueOf(item, index));
    if (wants && stored !== value && !about.includes(value)) lost.push(`${value} is gone without a word`);
    if (about.length > 1) lost.push('Asked twice about the same');
    if (back && about.includes(back)) lost.push(`asked about ${back}, which she took back`);
    if (back && value && about.length === 0) {
      const [old, wanted] = [JSON.parse(back), JSON.parse(value)] as [unknown[], unknown[]];
      PARTS[index]!.forEach((key, at) => {
        if (old[at] !== wanted[at] && row[key] === old[at] && !theirFields.has(`${key} ${String(old[at])}`)) {
          lost.push(`${key} ${String(old[at])} is still stored, although she took it back`);
        }
      });
    }
    if (early || theirs[index]!.size > 0) continue;
    if (value && stored !== value && !about.includes(value)) lost.push(`${stored} is stored, and not ${value}, although nobody else changed it`);
  }
  // A question is about everything she changed at once, but someone else must have changed a part of it.
  if (!early && asked.some(({ about }) => about.every((index) => theirs[index]!.size === 0))) lost.push('Asked although nobody else changed it');
  const reports = app.saver.reports();
  if (reports.length !== asked.length) lost.push('A question isn’t shown');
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
