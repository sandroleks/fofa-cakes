// How a change is saved.
//
// The cached workspace only ever holds what the database confirmed. Her changes lie
// on top of it, in `queue`, from the moment she makes them (layers.ts). Each one is
// written to the outbox on this phone and then sent, one at a time and in order,
// until the database has given a clear answer. `settle` alone says what becomes of it:
//
//   saved                       it leaves the queue, and the confirmed copy takes it
//   refused, changed elsewhere  it leaves the screen; her cake is kept as a draft, and
//                               the caller or the shell tells her
//   unknown (no clear answer)   it stays, and is sent again later
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { sameCake } from '../domain/recipe';
import { bareCake, type Cake, type Ingredient, type Settings, type ShownCake } from '../domain/types';
import type { Result } from './changes';
import { contained, isPrice, putOn, rebased, supersedes, type CakeChange } from './conflicts';
import { confirm, lay, rowOf, type Change, type Kind } from './layers';
import type { Entry, Failure, Finished, Outbox } from './outbox';
import { createProblems, type Taker } from './problems';
import {
  brokenReport, explain, refusedByServer, reportOf, type Report, type SaveOutcome, type SaveProblem,
} from './reports';
import {
  hersIn, inPlaceOf, isRow, isStored, onView, partsIn, split, startOver, unanswered, withoutTakenBack, type RowChange,
} from './rows';
import type { Workspace } from './workspace';

export interface SaveState {
  kind: 'idle' | 'saving' | 'waiting';
  /** What the changes on their way are about. */
  names: string[];
  /** False when one of them couldn't be written to this phone. */
  kept: boolean;
  /** The changes kept on this phone couldn't be read. There may be some. */
  unreadable: boolean;
}

export interface SaverOptions {
  outbox: Outbox;
  drafts: {
    keep(cake: ShownCake, source: string, changedAt: string): Promise<boolean>;
    drop(cakeId: string, source: string): Promise<void>;
    /** Drops the drafts of a cake that hold just what was saved, and returns their sources. */
    dropIfSame(cakeId: string, saved: ShownCake): Promise<string[]>;
  };
  /** Whether the signed-in user is still the one these changes belong to. */
  owner(): Promise<boolean>;
  /** How long one change may take before its outcome counts as unknown. */
  limit?: number;
  /** Called after each change that was saved. */
  onSaved?(): void;
}

/** Sends one change. `late`: it had to wait, so it only goes over the value she started from. */
export type Send = (change: Change, late: boolean, signal: AbortSignal) => Promise<Result>;

/** Named when signing out would lose it. */
export const UNREADABLE = 'something this phone couldn’t read';

type Outcome = Result | Extract<Failure, { kind: 'refused' }> | { kind: 'unknown' };
const UNKNOWN: Outcome = { kind: 'unknown' };

interface Item extends Entry {
  /**
   * About how to send it: nothing has kept it waiting, so its first try is a plain
   * write. False from the moment it had to wait, even if it was never sent.
   */
  fresh: boolean;
  /**
   * About replacing it: it may have reached the database, so a newer change can't
   * take its place. A change can be both fresh and sent, or neither.
   */
  sent: boolean;
  kept: boolean;
  /** Settles when it has been written to this phone, or can't be. */
  written: Promise<unknown>;
  callers: ((outcome: SaveOutcome) => void)[];
  /** It holds the part of that change that needed no answer. */
  restOf?: Item;
  taker?: Taker;
}

export type Saver = ReturnType<typeof createSaver>;

export function createSaver(queryClient: QueryClient, key: QueryKey, send: Send, options: SaverOptions) {
  const { outbox, drafts, owner, limit = 15_000 } = options;
  /** In the order made. A failed one stays until she has seen the message. */
  let queue: Item[] = [];
  const finished = new Map<string, Finished>();
  let broken: Report[] = [];
  /** What she has saved during this visit, by row and part. Seeing it again is no change made elsewhere. */
  const own = new Map<string, unknown>();
  /** Rows that she has deleted herself during this visit. */
  const ownDeletes = new Set<string>();
  /** Cakes deleted during this visit, so that Undo can show them at once. */
  const removed = new Map<string, { cake: ShownCake; index: number }>();

  let allowed = false;
  let sending = false;
  let held = false;
  /** The last try had no clear answer. */
  let stuck = false;
  let stopped = false;
  /** She signed out: nothing may be written back. */
  let discarded = false;
  let draining = false;
  /** The one that is out. */
  let request: AbortController | undefined;
  let reading: Promise<void> | undefined;
  let ready = false;
  let unreadable = false;

  // What the screens see. Each is a new object only when it changed.
  const listeners = new Set<() => void>();
  let revision = 0;
  let state: SaveState = { kind: 'idle', names: [], kept: true, unreadable };
  /** Who tells her about the ones that failed. */
  const problems = createProblems(() => emit());
  let seen: { base: Workspace; revision: number; view: Workspace } | undefined;

  const pending = () => queue.filter((item) => !item.failed);

  function emit() {
    revision += 1;
    const waiting = pending();
    state = {
      kind: waiting.length === 0 ? 'idle' : held || stuck ? 'waiting' : 'saving',
      names: [...new Set(waiting.map((item) => item.name))],
      kept: waiting.every((item) => item.kept),
      unreadable,
    };
    problems.update(queue, broken);
    listeners.forEach((listener) => listener());
  }

  /**
   * The version a cake is sent with. A marked copy takes the version its change
   * got; with no stored result it keeps the old one, which the database refuses
   * if anyone else saved in between. No version is ever guessed.
   */
  const versionOf = (cake: ShownCake) =>
    (cake.after === undefined ? undefined : finished.get(cake.after)?.version) ?? cake.version;

  /** A cake as it is after this change, for the screen, a draft or an editor. */
  const marked = (cake: ShownCake, { id }: Entry): ShownCake => ({ ...cake, version: versionOf(cake), after: id });
  const cakeOf = (item: Item) => (item.change.type === 'cake' ? marked(item.change.cake, item) : undefined);

  function view(): Workspace | undefined {
    const base = queryClient.getQueryData<Workspace>(key);
    if (!base) return undefined;
    if (seen?.base !== base || seen.revision !== revision) {
      const top = pending().reduce(
        (workspace, item) => lay(workspace, item.change, item.at, (cake) => marked(cake, item)), base,
      );
      seen = { base, revision, view: top };
    }
    return seen.view;
  }

  const entryOf = ({ id, order, at, name, change, failed }: Item): Entry => ({ id, order, at, name, change, failed });

  /** `instead`: the change it replaces, which leaves the phone in the same moment. */
  async function write(item: Item, instead?: string): Promise<void> {
    // Not one that was closed meanwhile, or it would come back.
    if (discarded || !queue.includes(item)) return;
    const kept = await outbox.put(entryOf(item), instead);
    if (item.kept === kept) return;
    item.kept = kept;
    emit();
  }

  /** An unsent change that `change` can take the place of. Nothing builds on these two kinds. */
  function replaceable(change: Change): Item | undefined {
    if (change.type !== 'ingredient' && change.type !== 'settings') return undefined;
    const last = queue.findLast((item) => rowOf(item.change) === rowOf(change));
    return last?.change.type === change.type && !last.sent && !last.failed ? last : undefined;
  }

  /** Shows a change at once, writes it to the phone, and sends it when its turn comes. */
  function add(change: Change, name: string, taker?: Taker, id: string = crypto.randomUUID()): Promise<SaveOutcome> {
    if (change.type === 'remove') ownDeletes.add(rowOf(change));
    else ownDeletes.delete(rowOf(change));
    return new Promise((resolve) => {
      const mayAdd = allowed && !stopped;
      const older = mayAdd ? replaceable(change) : undefined;
      // Made from a failed change: that one is answered now, also if this one has to wait.
      const answered = mayAdd ? queue.find((other) => other.failed && contained(change).includes(other.id)) : undefined;
      const item: Item = {
        id, name, taker, at: new Date().toISOString(),
        order: older?.order ?? Math.max(Date.now(), (queue.at(-1)?.order ?? 0) + 1),
        change: older ? inPlaceOf(older.change as RowChange, change as RowChange) : change,
        callers: [...(older?.callers ?? []), resolve],
        fresh: sending && !stuck && pending().every((other) => other.fresh),
        sent: false, kept: true, written: Promise.resolve(),
      };
      queue = older ? queue.map((other) => (other === older ? item : other)) : [...queue.filter((other) => other !== answered), item];
      if (!mayAdd) {
        void fail(item, { kind: 'refused', message: explain({ code: 'not_allowed' }) });
        return;
      }
      const instead = older?.id ?? answered?.id;
      outbox.hold(entryOf(item), instead);
      item.written = write(item, instead).then(() => { if (!sending) tellWaiting(); });
      emit();
      void drain();
    });
  }

  async function drain(): Promise<void> {
    if (draining || !ready) return;
    draining = true;
    try {
      for (;;) {
        const item = queue.find((other) => !other.failed);
        if (!item || stopped || !sending) return;
        item.sent = true;
        await item.written;
        const goOn = await outbox.inTurn(() => handle(item), limit) ?? await settle(item, UNKNOWN);
        if (!goOn) return;
      }
    } finally {
      draining = false;
      // Only now, so that a caller who tries again at once isn't ignored.
      if (stuck) tellWaiting();
    }
  }

  function tellWaiting() {
    for (const item of pending()) tell(item, { kind: 'waiting', cake: cakeOf(item) });
  }

  /** One try, while no other tab is sending. False when nothing more can be sent now. */
  async function handle(item: Item): Promise<boolean> {
    // Another tab may have dealt with it. One that isn't on the phone is only known here.
    const found = item.kept ? await outbox.find(item.id) : null;
    if (stopped || !sending || !queue.includes(item)) return false;
    if (found?.entry?.failed) return settle(item, found.entry.failed);
    if (found && !found.entry) {
      const { finished: note } = found;
      if (note?.closed) {
        // It failed there and she has seen the message, or a newer one took its place.
        queue = queue.filter((other) => other !== item);
        emit();
        tell(item, { kind: 'refused', message: explain({ code: 'closed' }) });
        void queryClient.invalidateQueries({ queryKey: key });
        return true;
      }
      if (note) return settle(item, { kind: 'saved', version: note.version });
      // Gone without a note, so nobody knows what became of it. `attempt` keeps it
      // on the phone again, and sends it with care.
      item.fresh = false;
      item.kept = false;
    }
    const outcome = await attempt(item);
    return !stopped && queue.includes(item) && settle(item, outcome);
  }

  /** Whatever isn't a clear answer, for the right account and in time, is "unknown". */
  async function attempt(item: Item): Promise<Outcome> {
    const current = new AbortController();
    request = current;
    const { signal } = current;
    const givenUp = new Promise<Outcome>((resolve) => {
      signal.addEventListener('abort', () => resolve(UNKNOWN));
    });
    const work = async (): Promise<Outcome> => {
      if (!(await owner())) return UNKNOWN;
      signal.throwIfAborted();
      if (!item.fresh && !item.kept) {
        await write(item);
        if (!item.kept) emit();
        signal.throwIfAborted();
      }
      const late = !item.fresh || (isRow(item.change) && item.change.compares === true);
      const outcome = await send(withVersion(item.change), late, signal).catch((problem: unknown): Outcome =>
        (refusedByServer(problem) ? { kind: 'refused', message: explain(problem) } : UNKNOWN));
      // The account may have changed while the request was out.
      return (await owner()) ? outcome : UNKNOWN;
    };
    // Cancelled, so that it can't arrive much later.
    const timer = setTimeout(() => current.abort(), limit);
    try {
      return await Promise.race([work().catch(() => UNKNOWN), givenUp]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** As it goes to the database: without marks, and with the version to go by. */
  function withVersion(change: Change): Change {
    const settled = (cake: ShownCake): Cake => ({ ...bareCake(cake), version: versionOf(cake) });
    if (change.type === 'cake') return { ...change, cake: settled(change.cake) };
    if (change.type === 'remove' && change.kind === 'cakes' && change.from) {
      return { ...change, from: settled(change.from as ShownCake) };
    }
    return change;
  }

  /** The only place that says what becomes of a change. False when it stays, to be sent again. */
  async function settle(item: Item, outcome: Outcome): Promise<boolean> {
    stuck = outcome.kind === 'unknown';
    if (outcome.kind === 'unknown') {
      // Everything behind it waits too.
      pending().forEach((other) => { other.fresh = false; });
      emit();
      return false;
    }
    if (outcome.kind === 'saved') await finish(item, outcome);
    else {
      const merged = outcome.kind === 'changed-elsewhere' ? rebased(item.change, outcome.theirs) : undefined;
      if (merged) await rebase(item, merged, (outcome as { theirs: Cake | Ingredient | Settings }).theirs);
      else {
        const { change } = item;
        // The question is only about what she changed, and so is her answer.
        if (outcome.kind === 'changed-elsewhere' && isRow(change) && change.compares && change.from && outcome.theirs) {
          const { asked, rest } = split(change, outcome.theirs as Ingredient | Settings);
          if (rest) goAhead(rest, item);
          item.change = asked;
        }
        await fail(item, outcome);
      }
    }
    void queryClient.invalidateQueries({ queryKey: key });
    return true;
  }

  /** What needs no answer goes out by itself, straight after `item` and before what was made on top of it. */
  function goAhead(change: RowChange, item: Item) {
    const next = queue.find((other) => other.order > item.order);
    const rest: Item = {
      ...item, id: crypto.randomUUID(), order: (item.order + (next?.order ?? item.order + 1)) / 2, change,
      restOf: item, callers: [], fresh: false, sent: false, kept: true,
    };
    queue = [...queue, rest].sort((a, b) => a.order - b.order);
    // First of all on the phone: the question is about to be reduced to the other part.
    outbox.hold(entryOf(rest));
    rest.written = write(rest);
  }

  /** What she changed goes on what the other device has. It is sent once more, unless they chose the same. */
  async function rebase(item: Item, change: Change, theirs: Cake | Ingredient | Settings): Promise<void> {
    await accept(item, { kind: 'changed-elsewhere', theirs });
    item.change = change;
    const isThere = change.type === 'cake' ? (theirs as Cake).myPrice === change.cake.myPrice
      : isRow(change) && isStored(change, theirs as Ingredient | Settings);
    if (isThere) await finish(item, { kind: 'saved', version: (theirs as Cake).version });
    else await write(item);
    emit();
  }

  /** Puts an answer into the confirmed copy. A fetch that started before it would bring the old value back. */
  async function accept({ change, at }: Item, result: Result): Promise<void> {
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData<Workspace>(key, (old) => old && confirm(old, change, at, result));
  }

  async function finish(item: Item, result: Extract<Result, { kind: 'saved' }>): Promise<void> {
    if (item.change.type === 'restore' && result.cake && result.version !== undefined) {
      // On the phone before this is done: made from an old copy, it must not go out as it is.
      const next = queue.find(({ change }) => isPrice(change) && change.cake.after === item.id);
      if (next) {
        next.change = putOn(result.cake, next.change as CakeChange);
        await write(next);
      }
    }
    // Copies made from a merged change don't hold what the other device changed, so
    // they must not get its version: the database then refuses them.
    const merged = item.change.type === 'cake' && item.change.merged;
    const done = { version: merged ? undefined : result.version, at: Date.now() };
    finished.set(item.id, done);
    const { change: made } = item;
    if (isRow(made)) Object.entries(hersIn(made)).forEach(([part, value]) => own.set(`${rowOf(made)}/${part}`, value));
    await outbox.finish(item.id, done);
    await accept(item, result);
    queue = queue.filter((other) => other !== item);
    emit();
    await clearOlder(item, true);
    const { change } = item;
    tell(item, {
      kind: 'saved',
      cake: change.type === 'cake' ? { ...bareCake(change.cake), version: result.version ?? change.cake.version } : result.cake,
    });
    options.onSaved?.();
  }

  /** Off the screen, onto the phone, and then told: nothing is lost if the app closes in between. */
  async function fail(item: Item, failure: Failure): Promise<void> {
    const mine = cakeOf(item);
    if (failure.kind === 'changed-elsewhere') await accept(item, failure);
    item.failed = { ...failure, draft: false };
    const left = takeOver(item);
    if (!left) {
      // She has taken all of it back already, and with it what it had answered.
      await clearOlder(item);
      await close(item.id);
      tell(item, { kind: 'refused', message: explain({ code: 'closed' }) });
      return;
    }
    item.change = left;
    emit();
    if (!discarded) {
      await keep(item);
      if (!mine || item.failed.draft) await clearOlder(item);
    }
    const problem: SaveProblem = failure.kind === 'changed-elsewhere' && mine
      ? { kind: failure.kind, mine, theirs: failure.theirs as Cake | null }
      : { kind: 'refused', message: failure.kind === 'refused' ? failure.message : reportOf(item).text, mine };
    // The shell also tells her when the phone couldn't keep her cake. It stays in the
    // outbox either way, until she has answered: she may close the app first.
    problems.tell(item, item.taker, problem, !mine || item.failed.draft);
    emit();
    tell(item, problem);
  }

  /**
   * The next change to the row started from a value that never arrived. It takes over the one
   * before. Returns what is left of the failed one: null when she has taken it back.
   */
  function takeOver(item: Item): Change | null {
    const next = queue.find((other) => other.order > item.order && !other.failed
      && other.restOf !== item && rowOf(other.change) === rowOf(item.change));
    if (!next || !('from' in next.change)) return item.change;
    const left = withoutTakenBack(item, next.change);
    next.change = startOver(next.change, item);
    next.fresh = false;
    next.written = write(next);
    return left;
  }

  /** Her cake as a draft, and only then the change marked as failed. */
  async function keep(item: Item): Promise<void> {
    const mine = cakeOf(item);
    if (mine) item.failed!.draft = await drafts.keep(mine, item.id, item.at);
    await write(item);
  }

  /** What `item` contains, or makes pointless, needs no message or draft of its own. */
  async function clearOlder(item: Item, saved = false): Promise<void> {
    const { change } = item;
    const older = new Set(queue.filter((other) => supersedes(item, other)).map((other) => other.id));
    /** Where the drafts came from that are gone already. Dropping them again could hit a newer one. */
    let dropped: string[] = [];
    for (const other of queue) {
      if (!other.failed || other.order >= item.order || rowOf(other.change) !== rowOf(change)) continue;
      if (!isRow(other.change) || !isRow(change)) continue;
      const left = unanswered(other, change);
      if (!left) older.add(other.id);
      else if (left !== other.change) {
        other.change = left;
        emit();
        await write(other);
      }
    }
    if (change.type === 'cake') {
      const { cake } = change;
      contained(change).forEach((id) => older.add(id));
      // Neither does the same thing, typed again: it is stored now. Not while a later
      // change waits: that one will be saved over it, and she may have gone back to this.
      if (saved && !pending().some((other) => rowOf(other.change) === rowOf(change))) {
        for (const { failed, id, change: other } of queue) {
          if (failed && other.type === 'cake' && other.cake.id === cake.id && sameCake(other.cake, cake)) older.add(id);
        }
        dropped = await drafts.dropIfSame(cake.id, cake);
      }
      await Promise.all([...older].map((id) => drafts.drop(cake.id, id)));
    }
    const told = [...older, ...dropped].filter((id) => itemOf(id)?.failed || broken.some((report) => report.id === id));
    await Promise.all(told.map(close));
  }

  /** A change that won't be sent any more, and that she needn't hear about again. */
  async function close(id: string): Promise<void> {
    if (discarded) return;
    forget(id);
    await outbox.close(id);
  }

  function forget(id: string) {
    finished.set(id, { closed: true, at: Date.now() });
    queue = queue.filter((item) => item.id !== id);
    broken = broken.filter((report) => report.id !== id);
    emit();
  }

  const tell = (item: Item, outcome: SaveOutcome) => item.callers.forEach((caller) => caller(outcome));

  /** Reads what is kept on this phone, and adds what isn't known here yet. */
  const read = () => (reading ??= merge().finally(() => { reading = undefined; }));

  async function merge(): Promise<void> {
    const stored = await outbox.load();
    if (discarded) return;
    unreadable = Boolean(stored.unreadable);
    stored.finished.forEach((note, id) => finished.set(id, note));
    // Closed in another tab.
    queue = queue.filter((item) => !(item.failed && finished.get(item.id)?.closed));
    // One that left the outbox while it was being read is known by its note.
    const isNew = ({ id }: { id: string }) => !finished.has(id) && !itemOf(id) && !broken.some((report) => report.id === id);
    const added = stored.entries.filter(isNew).map((entry): Item => ({
      ...entry, fresh: false, sent: true, kept: true, written: Promise.resolve(), callers: [],
    }));
    added.filter(({ failed }) => failed).forEach(problems.remember);
    if (added.length > 0) queue.forEach((item) => { item.fresh = false; });
    if (!ready) {
      // What she did since the start comes last, also when the phone's clock says otherwise.
      let last = Math.max(0, ...added.map((item) => item.order));
      for (const item of queue.filter((other) => other.order <= last)) {
        item.order = last += 1;
        item.written = write(item);
      }
    }
    queue = [...added, ...queue].sort((a, b) => a.order - b.order);
    emit();
    const damaged = await Promise.all(stored.broken.filter(isNew).map(async ({ id, name, cake }) => {
      const draft = cake && await drafts.keep({ ...cake, after: id }, id, new Date().toISOString());
      return brokenReport(id, name, draft ? cake.id : undefined);
    }));
    broken = [...broken, ...damaged];
    ready = true;
    emit();
  }

  const itemOf = (id: string) => queue.find((item) => item.id === id);
  const shown = (kind: Kind, id: string) => view()?.[kind].find((item) => item.id === id);
  const nameOf = (kind: Kind, id: string) => shown(kind, id)?.name ?? (kind === 'cakes' ? 'a cake' : 'an ingredient');

  /** What she changed in a form, on what she sees now. */
  function onTop(change: RowChange, now: Ingredient | Settings | null): RowChange {
    if (!now || !change.from) return change;
    const row = rowOf(change);
    const waiting = (part: string, value: unknown, without?: Item) => pending().some((item) =>
      item !== without && isRow(item.change) && rowOf(item.change) === row && hersIn(item.change)[part] === value);
    const all = queryClient.getQueryData<Workspace>(key);
    const stored = change.type === 'settings' ? all?.settings : all?.ingredients.find(({ id }) => id === change.item.id);
    const known = partsIn(change, stored ?? now);
    const older = replaceable(change);
    return onView(change, now,
      (part, value) => own.get(`${row}/${part}`) === value || waiting(part, value),
      (part, value) => known[part] !== value && !waiting(part, value, older), ownDeletes.has(row));
  }

  /** Each promise settles after the first try, and never rejects. */
  const changes = {
    cake: (cake: ShownCake, taker?: Taker) => add({ type: 'cake', cake }, nameOrNew(cake), taker),

    /**
     * Only her price; the rest stays as it is stored. `from` is the cake as it was when
     * she began, or, for Undo, as the save returned it. When the price has changed since
     * then, the database refuses the old version, and she is asked.
     */
    price(from: ShownCake, price: number | null): Promise<SaveOutcome> {
      const now = shown('cakes', from.id) as ShownCake | undefined;
      const base = now?.myPrice === from.myPrice ? now : from;
      // Whatever she wanted the price to be before, this is what she wants now.
      const replaces = queue.findLast(({ change }) => isPrice(change) && change.cake.id === from.id)?.id;
      return add({ type: 'cake', cake: { ...base, myPrice: price }, wasPrice: from.myPrice, replaces }, nameOrNew(from));
    },

    /** Her version after all, over the one `changed-elsewhere` returned. */
    keepMine(mine: ShownCake, theirs: Cake | null, taker?: Taker): Promise<SaveOutcome> {
      const cake = bareCake(mine);
      const replaces = mine.after;
      // The answer to a question about a price is again only about the price.
      const asked = queue.find(({ id, change }) => id === replaces && isPrice(change))?.change as CakeChange | undefined;
      if (theirs) {
        const wasPrice = asked && theirs.myPrice;
        return add({ type: 'cake', cake: { ...cake, version: theirs.version }, replaces, wasPrice }, nameOrNew(mine), taker);
      }
      // Deleted elsewhere: brought back first, and then hers over whatever that was. A
      // price goes on the cake that comes back (`finish`).
      const back = crypto.randomUUID();
      void add({ type: 'restore', kind: 'cakes', id: mine.id, over: true }, nameOrNew(mine), undefined, back);
      return add({ type: 'cake', cake: { ...cake, after: back }, replaces, wasPrice: asked?.wasPrice }, nameOrNew(mine), taker);
    },

    /**
     * With `from`, the value she started from, only what she changed is written, and it is
     * compared with the database first: that alone knows what this phone hasn't heard of.
     */
    ingredient(item: Ingredient, from?: Ingredient | null): Promise<SaveOutcome> {
      const now = (shown('ingredients', item.id) as Ingredient | undefined) ?? null;
      const name = item.name.trim();
      if (from === undefined) return add({ type: 'ingredient', item, from: now }, name);
      return add(onTop({ type: 'ingredient', item, from, compares: true }, now), name);
    },

    /** `from`: as for an ingredient. */
    settings(settings: Settings, from?: Settings): Promise<SaveOutcome> {
      const now = view()?.settings ?? from ?? settings;
      if (from === undefined) return add({ type: 'settings', settings, from: now }, 'Settings');
      return add(onTop({ type: 'settings', settings, from, compares: true }, now), 'Settings');
    },

    remove(kind: Kind, id: string): Promise<SaveOutcome> {
      const from = shown(kind, id) ?? null;
      if (kind === 'cakes' && from) {
        removed.set(id, { cake: from as ShownCake, index: view()!.cakes.findIndex((cake) => cake.id === id) });
      }
      return add({ type: 'remove', kind, id, from: from as ShownCake | Ingredient | null }, nameOf(kind, id));
    },

    restore(kind: Kind, id: string): Promise<SaveOutcome> {
      const before = kind === 'cakes' ? removed.get(id) : undefined;
      return add({ type: 'restore', kind, id, ...before }, before?.cake.name ?? nameOf(kind, id));
    },
  };

  return {
    ...changes,

    /** The confirmed workspace with every change on its way on top. */
    view,
    state: () => state,
    reports: problems.reports,
    questions: problems.questions,
    askPrices: problems.askPrices,
    enter: problems.enter,
    leave: problems.leave,
    subscribe(listener: () => void) {
      listeners.add(listener);
      const unsubscribe = queryClient.getQueryCache().subscribe(listener);
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    },

    /** She gives up her version for the stored one: its problem is settled, and its draft goes. */
    async giveUp({ id: cakeId, after: id }: ShownCake): Promise<void> {
      // Never something that is still on its way.
      if (id === undefined || pending().some((item) => item.id === id)) return;
      forget(id);
      await drafts.drop(cakeId, id);
      // Last, so that she is asked again if the app closes in between.
      if (!discarded) await outbox.close(id);
    },

    /** She closed a message, or keeps the other device's value. A draft stays. */
    dismiss: close,
    /** She wants her value after all: the same change once more, over what is there now. */
    async insist(id: string): Promise<void> {
      const item = itemOf(id);
      if (!item || !allowed) return;
      const { change } = item;
      const { theirs } = item.failed?.kind === 'changed-elsewhere' ? item.failed : { theirs: null };
      // Over what the question showed. If that has changed too, she is asked once more.
      const over = isRow(change) && change.compares && theirs ? theirs : undefined;
      if (change.type === 'ingredient') void changes.ingredient(change.item, over as Ingredient | undefined);
      else if (change.type === 'settings') void changes.settings(change.settings, over as Settings | undefined);
      else if (change.type === 'remove') void changes.remove(change.kind, change.id);
      // The new one is on the phone before the old one goes.
      await Promise.all(queue.map((other) => other.written));
      await close(id);
    },

    /**
     * Reads the outbox and goes on sending. Call it again whenever she comes back to
     * the app: another tab may have left something behind. Also after `stop`.
     */
    async start(): Promise<void> {
      if (discarded) return;
      stopped = false;
      await read();
      // Not awaited: a request may take its whole limit.
      void drain();
    },
    /** Sends nothing more. What is on its way stays on the phone. */
    stop() {
      stopped = true;
      request?.abort();
      tellWaiting();
    },
    /** Whether she may make new changes. */
    setAllowed(next: boolean) {
      allowed = next;
    },
    /** Whether changes may be sent. `isHeld`: she should be told that they wait. */
    setSending(next: boolean, isHeld = false) {
      sending = next;
      if (!sending) {
        pending().forEach((item) => { item.fresh = false; });
        tellWaiting();
      }
      if (held !== isHeld) {
        held = isHeld;
        emit();
      }
      void drain();
    },
    /** Try again now. */
    async kick(): Promise<void> {
      if (stopped) return;
      if (unreadable) await read();
      void drain();
      for (const item of queue) {
        if (problems.isTold(item) && item.change.type === 'cake' && !item.failed!.draft) await keep(item);
      }
      emit();
    },
    /** What signing out would lose, by name. */
    unsaved: () => [...queue.map((item) => item.name), ...(unreadable || broken.length > 0 ? [UNREADABLE] : [])],
    /** She signed out: forgets everything. */
    async discard(): Promise<void> {
      discarded = true;
      stopped = true;
      request?.abort();
      await reading;
      queue = [];
      broken = [];
      emit();
      await outbox.clear();
    },
  };
}

const nameOrNew = (cake: Cake) => cake.name.trim() || 'a new cake';
