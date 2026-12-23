// Two devices change one cake at random: its price, the switch, the weight and the description
// for the menu, its recipe, and whether it is there at all. Replies are slow or get lost, the
// database refuses some texts, and the app restarts. She has recipes that she left unfinished, an
// editor in which she types on after saving, forms that were open for a while, and Undo of a
// change and of deleting. The rules of the screens are the real ones. Whatever happens: nothing of hers may vanish without a word, nothing of the
// other device may be overwritten that she hadn't seen, and nobody else is blamed for hers.
import { QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import type { Result } from '../../src/data/changes';
import type { Change } from '../../src/data/layers';
import type { SaveOutcome, SaveProblem } from '../../src/data/reports';
import { createSaver } from '../../src/data/saver';
import type { Workspace } from '../../src/data/workspace';
import { newCake, sameCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, bareCake, type Cake, type ShownCake } from '../../src/domain/types';
import { arrived as arrivedForm, chosen, goOn, hasArrived, notSaved, type Form } from '../../src/screens/EditCake/form';
import { comeBack, draftsBack, goneWith } from '../../src/screens/EditCake/unfinished';
import { goOnWith } from '../../src/screens/EditCake/whatToOpen';
import { phone, type KeptDraft } from './phone';

/** `name` stands for the recipe. */
const FIELDS = ['myPrice', 'weightLabel', 'description', 'onMenu', 'name'] as const;
type Field = (typeof FIELDS)[number];
type Value = string | number | boolean | null;
const TEXTS = ['weightLabel', 'description'] as const;

/** Always the same numbers for the same seed. */
function dice(seed: number) {
  let state = seed * 2654435761 % 4294967296;
  return (sides: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * sides);
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));
const START: Cake = { ...newCake('lemon', DEFAULT_SETTINGS), name: 'Lemon', version: 1, myPrice: 40 };

async function play(seed: number) {
  const roll = dice(seed);
  const log: string[] = [];
  const lost: string[] = [];
  /** So that no value is ever there twice. */
  let count = 100;
  const valueFor = (field: Field, now: Cake, hers: boolean): Value => {
    count += 1;
    if (field === 'onMenu') return !now.onMenu;
    if (field === 'myPrice') return count;
    // The database refuses these.
    return `${field === 'weightLabel' && hers && roll(10) === 0 ? 'bad' : field.slice(0, 4)} ${count}`;
  };
  const text = (cake: ShownCake) => `v${cake.version}${cake.after ? `/${cake.after.slice(0, 4)}` : ''} ${FIELDS.map((field) => cake[field]).join('|')}`;

  let row = START;
  let deleted = false;
  /** Who has ever deleted it, and whether the other device has done anything at all. */
  let [deletedThere, touchedThere] = [false, false];
  /** Fofa was closed since she deleted it, and only remembers that while it is open. */
  let forgets = false;
  let bad = 0;
  /** Her last wish for each. `wants`: it has to be stored, or she has to be told. */
  const hers = Object.fromEntries(FIELDS.map((field) => [field, { value: undefined as Value | undefined, wants: false, seen: new Set<Value>([START[field]]) }])) as
    Record<Field, { value: Value | undefined; wants: boolean; seen: Set<Value> }>;
  const theirs = Object.fromEntries(FIELDS.map((field) => [field, new Set<Value>()])) as Record<Field, Set<Value>>;
  const arrived = () => FIELDS.forEach((field) => { if (hers[field].value === row[field]) hers[field].wants = false; });
  const sees = (cake: Cake) => FIELDS.forEach((field) => hers[field].seen.add(cake[field]));

  /** Who has stored what is there now. */
  const lastBy: Partial<Record<Field, 'her' | 'other'>> = {};
  /** Every recipe that was ever stored. */
  const names = new Set([START.name]);
  /** Requests that take their time. */
  let slow: (() => void)[] = [];
  const send = async (change: Change, late: boolean): Promise<Result> => {
    const delay = async () => { if (roll(100) < bad) await new Promise<void>((resolve) => { slow.push(resolve); }); };
    await delay();
    const fate = roll(100) < bad ? roll(4) : 3;
    if (fate === 0) throw new TypeError('Failed to fetch');
    const answer = ((): Result => {
      if (change.type === 'remove') {
        const from = change.from as Cake;
        if (deleted) return { kind: 'saved' };
        if (late && from.version !== row.version && !sameCake(from, row)) return { kind: 'changed-elsewhere', theirs: { ...row } };
        [row, deleted] = [{ ...row, version: row.version + 1 }, true];
        log.push('   deleted');
        return { kind: 'saved' };
      }
      if (change.type === 'restore') {
        // Hers goes over whatever it was when it was deleted: that is what she was asked.
        if (change.over && deleted) sees(row);
        const isHers = (change.over && deleted) || (change.cake && sameCake(row, change.cake));
        if (deleted) [row, deleted] = [{ ...row, version: row.version + 1 }, false];
        log.push(`   back ${text(row)}`);
        return { kind: 'saved', version: isHers ? row.version : undefined, cake: { ...row } };
      }
      const { cake } = change as { cake: Cake };
      if (deleted) return { kind: 'changed-elsewhere', theirs: null };
      if (cake.weightLabel.startsWith('bad')) throw Object.assign(new Error('check'), { code: '23514' });
      if (cake.version !== row.version) {
        return sameCake(cake, row) ? { kind: 'saved', version: row.version } : { kind: 'changed-elsewhere', theirs: { ...row } };
      }
      for (const field of FIELDS) {
        if (field !== 'onMenu' && cake[field] !== row[field] && theirs[field].has(row[field]) && !hers[field].seen.has(row[field])) {
          lost.push(`overwrote ${String(row[field])} with ${String(cake[field])}`);
        }
      }
      for (const field of FIELDS) if (cake[field] !== row[field]) lastBy[field] = 'her';
      row = { ...cake, version: row.version + 1 };
      log.push(`   stored ${text(row)}`);
      arrived();
      names.add(row.name);
      return { kind: 'saved', version: row.version };
    })();
    await delay();
    if (fate === 1) throw new TypeError('The reply was lost');
    return answer;
  };

  const device = phone();
  const open = (cake: Cake | null) => {
    const queryClient = new QueryClient();
    const put = (stored: Cake | null) => queryClient.setQueryData<Workspace>(['w'], { settings: DEFAULT_SETTINGS, ingredients: [], cakes: stored ? [{ ...stored }] : [] });
    put(cake);
    const saver = createSaver(queryClient, ['w'], send, { outbox: device.outbox, drafts: device.drafts, owner: async () => true });
    saver.askPrices();
    saver.askMenu();
    saver.setAllowed(true);
    saver.setSending(true);
    void saver.start();
    return { saver, put, base: () => queryClient.getQueryData<Workspace>(['w'])!.cakes[0] };
  };
  let app = open(row);
  const now = () => (deleted ? null : row);
  const shown = () => app.saver.view()!.cakes[0]! as ShownCake;
  const wish = (field: Field, value: Value, wants = true) => Object.assign(hers[field], { value, wants: wants && value !== row[field] });

  /** The editor, with its own rules (form.ts). `useSaving` only adds what is on the screen. */
  let blamed = false;
  /** One from before, made on top of what never arrived, still shows the price of that time. */
  let isOld = false;
  interface Editor { form: Form; here: boolean; screen: object; waiting: ShownCake | null; busy: boolean; app: typeof app }
  let editor: Editor | null = null;
  /** What comes later is newer. */
  let clock = 0;
  const time = () => String(clock += 1).padStart(6, '0');
  const editDraft = () => device.keptDrafts.get('lemon/edit');
  const keep = ({ cake, began }: Form) => {
    device.keptDrafts.set('lemon/edit', structuredClone({ cake, source: 'edit', changedAt: time(), ...(began && { base: began }) }));
  };
  const leave = () => {
    if (!editor) return;
    editor.here = false;
    editor.app.saver.leave(editor.screen);
    editor = null;
  };
  const openEditor = (form: Form) => {
    leave();
    editor = { form, here: true, screen: {}, waiting: null, busy: false, app };
    app.saver.enter(editor.screen);
  };
  const type = (open: Editor) => {
    const name = valueFor('name', open.form.cake, true) as string;
    open.form = { ...open.form, cake: { ...open.form.cake, name } };
    wish('name', name);
    keep(open.form);
    log.push(`she types ${text(open.form.cake)}`);
  };
  const onArrival = (open: Editor, sent: Cake, returned: ShownCake) => {
    const { cake: before } = open.form;
    const { form: next, isDone } = arrivedForm(open.form, sent, returned);
    open.form = next;
    open.waiting = null;
    log.push(`   editor: saved, ${isDone ? 'closes' : 'goes on'} with ${text(next.cake)}`);
    if (!open.here) {
      if (!isDone && open.app === app && editDraft() && sameCake(editDraft()!.cake, before)) keep(next);
      return;
    }
    if (isDone) leave();
    else keep(next);
  };
  const settleForm = async (open: Editor, sent: ShownCake, outcome: Promise<SaveOutcome>) => {
    open.form = { ...open.form, sent };
    open.busy = true;
    const result = await outcome;
    if (result.kind === 'saved' || result.kind === 'waiting') open.busy = false;
    if (result.kind === 'saved') onArrival(open, sent, result.cake!);
    else if (result.kind === 'waiting' && open.here) {
      open.form = goOn(open.form, result.cake!);
      open.waiting = result.cake!;
    }
  };
  const submit = (open: Editor) => {
    // The button is off until there is an answer.
    if (open.busy) return;
    const { saver } = open.app;
    const onProblem = (problem: SaveProblem) => {
      open.waiting = null;
      open.busy = false;
      const { form: next, again } = notSaved(open.form, problem);
      const { began } = open.form;
      open.form = next;
      log.push(`   editor: ${again ? 'both stay' : problem.kind}`);
      if (again || problem.mine) keep(next);
      if (again) {
        void settleForm(open, next.cake, saver.keepMine(next.cake, again, { screen: open.screen, onProblem }));
        return;
      }
      if (problem.kind !== 'changed-elsewhere' || !problem.theirs) return;
      const { mine, theirs: other } = problem;
      // One made on top of a recipe that never arrived is another matter.
      if (theirs.name.size === 0 && began && names.has(began.name)) blamed = true;
      if (roll(2)) return;
      hers.name.seen.add(other.name);
      open.form = chosen(open.form, other, mine);
      void settleForm(open, open.form.cake, saver.keepMine(open.form.cake, other, { screen: open.screen, onProblem }));
    };
    keep(open.form);
    log.push(`she saves ${text(open.form.cake)}`);
    void settleForm(open, open.form.cake, saver.cake(open.form.cake, { screen: open.screen, onProblem }));
  };

  /** A cake she deleted, for Undo, as deleting.ts does it. */
  let deletion: { cake: ShownCake; gone: KeptDraft[]; undone: boolean } | null = null;
  const deleteIt = () => {
    const { saver } = app;
    const mine = { cake: shown(), gone: [] as KeptDraft[], undone: false };
    const at = time();
    deletion = mine;
    void saver.remove('cakes', 'lemon').then(({ kind }) => {
      if (kind !== 'saved' || mine.undone) return;
      // The saver's own have a real time, which is later than any here.
      mine.gone = [...device.keptDrafts.values()].filter((draft) => draft.source !== 'edit' || goneWith([draft], at).length > 0);
      for (const { cake, source } of mine.gone) {
        if (source !== 'edit') void saver.giveUp(cake);
        device.keptDrafts.delete(`lemon/${source}`);
      }
    });
  };
  const undoDelete = () => {
    const { cake } = deletion!;
    const gone = comeBack(deletion!.gone, [...device.keptDrafts.values()]);
    deletion!.undone = true;
    deletion = null;
    const put = (draft: KeptDraft) => device.keptDrafts.set(`lemon/${draft.source}`, structuredClone(draft));
    gone.forEach(put);
    void app.saver.restore('cakes', 'lemon').then((restored) => {
      if (restored.kind !== 'saved' || !restored.cake) return;
      draftsBack(gone, [...device.keptDrafts.values()], cake, restored.cake).forEach((draft) => put(draft as KeptDraft));
    });
  };

  /** A form that has been open for a while. */
  let form: ShownCake | null = null;
  let undo: { cake: ShownCake; fields: Partial<Cake>; now: Partial<Cake> } | null = null;
  const change = (from: ShownCake, fields: Partial<Cake>, how = 'she') => {
    log.push(`${how}: ${JSON.stringify(fields)} from ${text(from)}`);
    const before = Object.fromEntries(Object.keys(fields).map((field) => [field, from[field as Field]])) as Partial<Cake>;
    for (const field of Object.keys(fields) as Field[]) {
      hers[field].seen.add(from[field]);
      wish(field, fields[field] as Value, how !== 'Undo');
    }
    undo = null;
    const outcome: Promise<SaveOutcome> = 'myPrice' in fields ? app.saver.price(from, fields.myPrice!) : app.saver.menu(from, fields);
    void outcome.then((result) => {
      if ((result.kind === 'saved' || result.kind === 'waiting') && result.cake) undo = { cake: result.cake, fields: before, now: fields };
    });
  };

  for (let step = 0; step < 14; step += 1) {
    bad = roll(3) * 35;
    let what = roll(23);
    // Without a cake on the screen there is only so much that she can do.
    if (!shown() && (what < 7 || (what > 7 && what < 12))) what = [7, 18, 19, 21][roll(4)]!;
    if (what < 7) {
      leave();
      const from = roll(4) === 0 && form ? form : shown();
      if (!form || roll(2)) form = shown();
      if (what < 2) change(from, { myPrice: valueFor('myPrice', from, true) as number });
      else if (what < 5) change(shown(), { onMenu: !shown().onMenu });
      else {
        const both = roll(3) === 0;
        change(from, Object.fromEntries(TEXTS.filter((_, at) => both || at === what - 5).map((field) => [field, valueFor(field, from, true)])));
      }
    } else if (what === 7 && undo) {
      const { cake, fields } = undo as { cake: ShownCake; fields: Partial<Cake> };
      change(cake, fields, 'Undo');
    } else if (what > 7 && what < 10) {
      // She types on in the open editor, or begins to change the recipe. Then she saves, or not.
      if (!editor || roll(2)) {
        const from = shown();
        sees(from);
        openEditor({ cake: from, began: bareCake(from) });
      }
      type(editor!);
      if (roll(3)) submit(editor!);
    } else if (what > 9 && what < 12) {
      const draft = editDraft() as KeptDraft | undefined;
      if (draft && draft.cake.name !== shown().name) {
        const start = goOnWith(draft, { cakes: [shown()], drafts: [...device.keptDrafts.values()], settings: DEFAULT_SETTINGS });
        log.push(`goes on with ${text(start.cake)}`);
        wish('name', start.cake.name);
        if (start.cake.myPrice !== app.base()?.myPrice) isOld = true;
        openEditor({ cake: start.cake, began: start.began, failed: start.failed });
        keep(editor!.form);
        submit(editor!);
      }
    } else if (what > 11 && what < 15 && !deleted) {
      const field = FIELDS[roll(5)]!;
      touchedThere = true;
      row = { ...row, [field]: valueFor(field, row, false), version: row.version + 1 };
      theirs[field].add(row[field]);
      lastBy[field] = 'other';
      arrived();
      log.push(`other: ${text(row)}`);
      if (roll(2)) app.put(now());
    } else if (what === 15) {
      const old = roll(2) ? app.base() ?? null : now();
      log.push(`restart with ${old ? text(old) : 'no cake'}`);
      app.saver.stop();
      if (deletion) forgets = true;
      deletion = null;
      device.closeTab();
      slow = [];
      await new Promise((resolve) => setTimeout(resolve, 5));
      app = open(old);
      [form, undo, editor] = [null, null, null];
      await settle();
    } else if (what === 16) {
      const online = roll(2) === 1;
      log.push(online ? 'online' : 'offline');
      app.saver.setSending(online, !online);
    } else if (what === 20) {
      if (shown()) {
        // Whatever she wanted before, she wants it gone now.
        log.push(`she deletes ${text(shown())}`);
        FIELDS.forEach((field) => { Object.assign(hers[field], { wants: false, value: undefined }); });
        leave();
        deleteIt();
      }
    } else if (what === 21) {
      if (!shown() && app.saver.state().kind === 'idle' && !deleted) app.put(now());
      // Undo, once, and only while its message is there.
      else if (!shown() && deletion) {
        log.push('she brings it back');
        undoDelete();
      }
    } else if (what === 22) {
      deleted = !deleted;
      [deletedThere, touchedThere] = [deletedThere || deleted, true];
      row = { ...row, version: row.version + 1 };
      log.push(`other: ${deleted ? 'deletes it' : 'brings it back'}`);
      if (roll(2)) app.put(now());
    } else if (what === 17) {
      log.push('leaves the editor');
      leave();
    } else {
      const all = [...app.saver.questions(), ...app.saver.menuQuestions()];
      const question = all[roll(all.length || 1)];
      if (question) {
        const { fields, mine, theirs: other } = question as (typeof all)[number] & { fields: Partial<Cake> };
        const uses = what === 18;
        log.push(`answers ${JSON.stringify(fields)}: ${uses ? 'mine' : 'theirs'}`);
        // It comes back with all of hers, over what it was. Or none of it matters any more.
        if (!other && uses) sees(row);
        if (!other && !uses) for (const field of FIELDS) if (field !== 'name') Object.assign(hers[field], { wants: false, value: undefined });
        for (const field of Object.keys(fields) as Field[]) {
          if (other) hers[field].seen.add(other[field]);
          if (uses) wish(field, fields[field] as Value);
          else if (hers[field].value === fields[field]) Object.assign(hers[field], { wants: false, value: undefined });
        }
        void (uses ? app.saver.keepMine(mine, other) : app.saver.giveUp(mine));
      }
    }
    if (editor && hasArrived((editor as Editor).waiting, shown())) onArrival(editor, (editor as Editor).waiting!, shown());
    if (roll(3) === 0) slow.splice(0).forEach((go) => go());
    if (roll(3)) await settle();
  }
  bad = 0;
  app.saver.setSending(true);
  for (let tries = 0; tries < 12; tries += 1) {
    slow.splice(0).forEach((go) => go());
    await settle();
    await app.saver.kick();
  }
  await settle();
  log.push(`end: ${deleted ? 'deleted ' : ''}${text(row)}`);

  const open_ = [...device.entries.values()].filter(({ failed }) => failed);
  const told = (field: Field) => open_.flatMap(({ change: made }) =>
    (made.type === 'cake' && (made.was ? field in made.was : field === 'name') ? [made.cake[field] as Value] : []));
  // The draft of a price holds all of the cake, but nobody saves it as a recipe.
  const recipes = [...device.keptDrafts.values()].filter(({ source }) => !open_.some(({ id, change: made }) => id === source && made.type === 'cake' && made.was)).map(({ cake }) => cake);
  for (const field of FIELDS) {
    const { value, wants } = hers[field];
    const about: Value[] = [...told(field), ...(field === 'name' ? device.kept().map((cake) => cake.name) : [])];
    if (wants && (deleted || row[field] !== value) && !about.includes(value!)) lost.push(`${field} ${String(value)} is gone without a word`);
    if (field !== 'onMenu' && value !== undefined && row[field] !== value && lastBy[field] === 'her' && !about.includes(value)) {
      lost.push(`${field} is ${String(row[field])} again, and not ${String(value)}`);
    }
    // What was stored when the other device deleted it can be hers, without her phone knowing.
    if (theirs[field].size === 0 && field !== 'name' && !deletedThere && !(isOld && field === 'myPrice') && open_.some(({ change: made, failed }) => made.type === 'cake' && made.was && field in made.was && failed!.kind === 'changed-elsewhere' && failed!.theirs)) {
      lost.push(`asked about ${field}, although nobody else changed it`);
    }
    if (field !== 'name' && told(field).length > 1) lost.push(`asked twice about ${field}`);
    if (field !== 'name') for (const draft of recipes) if (String(draft[field]).startsWith('bad')) lost.push('A recipe holds a refused text');
  }
  const gone = open_.filter(({ change: made, failed }) => made.type === 'cake' && made.was && failed!.kind === 'changed-elsewhere' && failed!.theirs === null);
  if (gone.length > 1) lost.push('Two questions about a deleted cake');
  if (gone.length > 0 && !deletedThere && !forgets && !app.saver.questions().concat(app.saver.menuQuestions()).some((one) => 'byHer' in one)) lost.push('Another device is blamed for her own deleting');
  if (!touchedThere && open_.some(({ change: made, failed }) => made.type === 'remove' && failed!.kind === 'changed-elsewhere')) lost.push('Not deleted, because of another device that did nothing');
  if (blamed) lost.push('Another device is blamed for the recipe');
  if (app.saver.state().kind !== 'idle') lost.push('Still waiting');
  const asked = app.saver.questions().length + app.saver.menuQuestions().length;
  if (asked + app.saver.reports().length < open_.filter(({ change: made }) => made.type === 'cake' && made.was).length) lost.push('Something isn’t shown');
  return { seed, lost, log, asked };
}

it('loses nothing of hers, overwrites nothing unseen, and asks only when both changed the same', async () => {
  const games = await Promise.all(Array.from({ length: Number(process.env.GAMES ?? 1000) }, (_, seed) => play(seed + 1)));
  expect(games.filter(({ lost }) => lost.length > 0).map(({ seed, lost }) => ({ seed, lost }))).toEqual([]);
  // The games are worth something: many end with a question, and many without.
  expect(games.filter(({ asked }) => asked > 0).length).toBeGreaterThan(games.length / 20);
  expect(games.filter(({ asked }) => asked === 0).length).toBeGreaterThan(games.length / 20);
});
