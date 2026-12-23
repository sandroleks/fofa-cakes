// How a change is saved.
//
// The cached workspace only ever holds what the database confirmed. Her changes lie
// on top of it, in `queue`, from the moment she makes them (layers.ts). Each one is
// written to the outbox on this phone and then sent, one at a time and in order,
// until the database has given a clear answer. `settle` alone says what becomes of it:
//
//   saved                       it leaves the queue, and the confirmed copy takes it
//   refused, changed elsewhere  it leaves the screen; her cake is kept as a draft, and
//                               the caller or the shell tells her. What she changed on
//                               top of it in a few fields goes on the stored cake (`follow`)
//   unknown (no clear answer)   it stays, and is sent again later
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { sameCake } from '../domain/recipe';
import { bareCake, type Cake, type Ingredient, type Settings, type ShownCake } from '../domain/types';
import { asSeenAt, asStored, madeFrom, onVersion, recipeOn } from '../domain/versions';
import type { Result } from './changes';
import { contained, questionOf, rebased, speaksFor, supersedes, type MenuQuestion } from './conflicts';
import type { Draft } from './drafts';
import {
  clashing, createSteps, goOnFrom, hersOf, isFields, isMenu, joined, keysOf, narrowed, only, putOn, sameField, splitFields,
  type FieldChange, type Fields, type MenuFields,
} from './fields';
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
    /** Changes the drafts of a cake where they are, from the moment of the call. */
    change(cakeId: string, change: (draft: Draft) => Draft): Promise<void>;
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
  /** Deleted elsewhere, and she leaves them so: up to which of her changes that counts. */
  const leftDeleted = new Map<string, number>();
  /** What went along when she deleted a cake that was gone already, for as long as Undo is there. */
  const dropped = new Map<string, FieldChange>();
  /** For copies of a cake that are older than what she has changed of it on another screen. */
  const steps = createSteps(finished);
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
  const mayAdd = () => allowed && !stopped;
  /** The stored cake, as far as this phone knows. */
  const confirmed = (id: string) => queryClient.getQueryData<Workspace>(key)?.cakes.find((cake) => cake.id === id);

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
  const marked = (cake: ShownCake, { id }: Entry): ShownCake => madeFrom(asStored(cake, versionOf(cake)), id);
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
  function add(change: Change, name: string, taker?: Taker, id: string = crypto.randomUUID(), order?: number): Promise<SaveOutcome> {
    if (change.type === 'remove') ownDeletes.add(rowOf(change));
    // A change to a deleted cake doesn't bring it back, as one to an ingredient does.
    else if (change.type !== 'cake') ownDeletes.delete(rowOf(change));
    return new Promise((resolve) => {
      const older = mayAdd() ? replaceable(change) : undefined;
      // Made from a failed change: that one is answered now, also if this one has to wait.
      const answered = mayAdd() ? queue.find((other) => other.failed && speaksFor(change, other)) : undefined;
      const item: Item = {
        id, name, taker, at: new Date().toISOString(),
        order: older?.order ?? order ?? Math.max(Date.now(), (queue.at(-1)?.order ?? 0) + 1),
        change: older ? inPlaceOf(older.change as RowChange, change as RowChange) : change,
        callers: [...(older?.callers ?? []), resolve],
        fresh: sending && !stuck && pending().every((other) => other.fresh),
        sent: false, kept: true, written: Promise.resolve(),
      };
      queue = older ? queue.map((other) => (other === older ? item : other))
        : [...queue.filter((other) => other !== answered), item].sort((a, b) => a.order - b.order);
      if (!mayAdd()) {
        void fail(item, { kind: 'refused', message: explain({ code: 'not_allowed' }) });
        return;
      }
      const instead = older?.id ?? answered?.id;
      outbox.hold(entryOf(item), instead);
      item.written = write(item, instead).then(() => { if (!sending) tellWaiting(); });
      // What she has changed on top of the one it takes the place of comes after it.
      if (order !== undefined && change.type === 'cake') {
        void follow(rowOf(change), item);
        // Deleted after that: she still means the same cake, unless it had changed there unseen.
        const last = pending().find((other) => other.order > item.order && other.change.type === 'remove' && rowOf(other.change) === rowOf(change));
        const from = last?.change.type === 'remove' ? last.change.from as ShownCake | null : null;
        if (from && versionOf(from) === change.cake.version) expect(item, madeFrom(change.cake, id));
      }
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
      const change = withVersion(item.change);
      if (isFields(change)) {
        // The version would let it over what is known to be there, and she hasn't seen that.
        const theirs = confirmed(change.cake.id);
        if (theirs?.version === change.cake.version && clashing(onHers(change, theirs), theirs).length > 0) return { kind: 'changed-elsewhere', theirs };
      }
      const outcome = await send(change, late, signal).catch((problem: unknown): Outcome =>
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
    const settled = (cake: ShownCake): Cake => asStored(cake, versionOf(cake));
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
      if (outcome.kind === 'changed-elsewhere' && isFields(item.change) && outcome.theirs) item.change = onHers(item.change, outcome.theirs as Cake);
      const merged = outcome.kind === 'changed-elsewhere' ? rebased(item.change, outcome.theirs) : undefined;
      const back = isDeletedCake(item.change, outcome) ? bringsBack(item) : undefined;
      if (merged) await rebase(item, merged, (outcome as { theirs: Cake | Ingredient | Settings }).theirs);
      else if (back) await putBehind(item, back);
      else {
        const { change } = item;
        // The question is only about what she changed, and so is her answer.
        if (outcome.kind === 'changed-elsewhere' && isRow(change) && change.compares && change.from && outcome.theirs) {
          const { asked, rest } = split(change, outcome.theirs as Ingredient | Settings);
          if (rest) goAhead(rest, item);
          item.change = asked;
        }
        if (outcome.kind === 'changed-elsewhere' && isFields(change) && outcome.theirs) {
          const { asked, rest } = splitFields(change, outcome.theirs as Cake);
          if (rest) goAhead(rest, item);
          item.change = asked;
        }
        await fail(item, outcome);
      }
    }
    void queryClient.invalidateQueries({ queryKey: key });
    return true;
  }

  /** Where to put a change that belongs before everything made since `item`. */
  function straightAfter({ order }: Item): number {
    const next = queue.find((other) => other.order > order);
    return (order + (next?.order ?? order + 1)) / 2;
  }

  /** A few fields of a cake that isn't there any more. */
  const isDeletedCake = (change: Change, outcome?: Outcome | Failure): boolean =>
    isFields(change) && outcome?.kind === 'changed-elsewhere' && outcome.theirs === null;

  /** She has deleted it herself after `item`, and that is still on its way. */
  const isDeletedLater = (item: Item) => pending().some(({ order, change }) =>
    order > item.order && change.type === 'remove' && rowOf(change) === rowOf(item.change));

  /** She is bringing the cake of `item` back already. */
  const bringsBack = (item: Item) => pending().find(({ order, change }) =>
    order > item.order && change.type === 'restore' && rowOf(change) === rowOf(item.change));

  /**
   * It goes on the cake that comes back, together with all others that were made before that: one
   * by one, an older value would lie on top of a newer one in between.
   */
  async function putBehind(item: Item, back: Item): Promise<void> {
    const moved = pending().filter(({ order, change }) =>
      order >= item.order && order < back.order && isFields(change) && rowOf(change) === rowOf(item.change));
    let last = back;
    for (const next of moved) {
      next.order = straightAfter(last);
      next.change = { ...next.change as FieldChange, cake: madeFrom((next.change as FieldChange).cake, back.id) };
      queue = [...queue].sort((a, b) => a.order - b.order);
      last = next;
    }
    emit();
    for (const next of moved) next.written = write(next);
    await Promise.all(moved.map((next) => next.written));
  }

  /** What needs no answer goes out by itself, straight after `item` and before what was made on top of it. */
  function goAhead(change: Change, item: Item) {
    const rest: Item = {
      ...item, id: crypto.randomUUID(), order: straightAfter(item), change,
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
    const isThere = isFields(change) ? keysOf(change.was).every((field) => sameField(theirs as Cake, change.cake, field))
      : isRow(change) && isStored(change, theirs as Ingredient | Settings);
    if (isThere) await finish(item, { kind: 'saved', version: (theirs as Cake).version });
    else {
      await write(item);
      await follow(rowOf(change), item);
    }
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
      for (const next of queue) {
        const { change: made } = next;
        if (!isFields(made) || made.cake.after !== item.id) continue;
        // She was asked: hers goes over what it was when it was deleted. After her own Undo, or if
        // someone else has brought it back, she is asked about what they changed.
        const was = item.change.over && result.version !== undefined ? only(result.cake, keysOf(made.was)) : made.was;
        next.change = putOn(result.cake, { ...made, was });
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
    // It is there. But not for long when she has deleted it since.
    if (made.type === 'cake' && !isDeletedLater(item)) ownDeletes.delete(rowOf(made));
    if (isFields(made)) keysOf(made.was).forEach((field) => own.set(`${rowOf(made)}/${field}`, made.cake[field]));
    await outbox.finish(item.id, done);
    await accept(item, result);
    queue = queue.filter((other) => other !== item);
    await follow(rowOf(made));
    emit();
    if (isFields(made) && done.version !== undefined) {
      const { version } = done;
      await changeDrafts(made.cake.id, (cake) => (cake.after === item.id ? asStored(cake, version) : cake));
    }
    await clearOlder(item, true);
    const { change } = item;
    tell(item, {
      kind: 'saved',
      cake: change.type === 'cake' ? asStored(change.cake, result.version ?? change.cake.version) : result.cake,
    });
    options.onSaved?.();
  }

  /** Off the screen, onto the phone, and then told: nothing is lost if the app closes in between. */
  async function fail(item: Item, failure: Failure): Promise<void> {
    const row = rowOf(item.change);
    const known = item.change.type === 'cake' ? confirmed(item.change.cake.id) : undefined;
    if (failure.kind === 'changed-elsewhere') await accept(item, failure);
    if (item.change.type === 'remove' && !isDeletedLater(item)) ownDeletes.delete(row);
    const byHer = failure.kind === 'changed-elsewhere' && failure.theirs === null && ownDeletes.has(row);
    item.failed = { ...failure, ...(byHer && { byHer }), draft: false };
    if (known) expect(item, known);
    const left = isFields(item.change) ? handOver(item, item.change) : takeOver(item);
    await follow(row);
    // First of all on the phone, or a restart would send them as they were.
    await Promise.all(pending().map((next) => next.written));
    if (!left) {
      // She has taken all of it back already, or changed it again, and with it what it had answered.
      await clearOlder(item);
      await close(item.id);
      tell(item, { kind: 'refused', message: explain({ code: 'closed' }) });
      return;
    }
    item.change = left;
    if (isDeletedCake(left, failure)) {
      const asked = queue.find((other) => other !== item && isDeletedCake(other.change, other.failed) && rowOf(other.change) === rowOf(left));
      // Or she has deleted it herself after that.
      const isAnswered = item.order <= (leftDeleted.get(row) ?? 0)
        || isDeletedLater(item);
      if (asked || isAnswered) {
        // One question for all of it: first there, and only then gone from here.
        if (asked) await join(asked, left as FieldChange);
        else if (isDeletedLater(item)) {
          const before = dropped.get(row);
          dropped.set(row, before ? joined(before, left as FieldChange) : left as FieldChange);
        }
        await close(item.id);
        tell(item, { kind: 'refused', message: explain({ code: 'closed' }) });
        return;
      }
    }
    if (isFields(left)) {
      const now = confirmed(left.cake.id);
      if (now) item.change = { ...left, cake: { ...now, ...hersOf(left) } };
    } else if (left.type === 'cake') {
      // Her recipe, with what she has changed on the menu since.
      const later = pending().filter((other) => other.order > item.order && isMenu(other.change) && rowOf(other.change) === rowOf(left));
      item.change = later.reduce((change, other) => ({ ...change, cake: { ...change.cake, ...hersOf(other.change as FieldChange) } }), left);
    }
    emit();
    const mine = cakeOf(item);
    // What the menu shows is no recipe that she could open again: the change itself keeps it.
    const hasDraft = mine !== undefined && !isMenu(item.change);
    if (!discarded) {
      await keep(item);
      if (!hasDraft || item.failed.draft) await clearOlder(item);
    }
    const problem: SaveProblem = failure.kind === 'changed-elsewhere' && mine
      ? { kind: failure.kind, mine, theirs: failure.theirs as Cake | null }
      : { kind: 'refused', message: failure.kind === 'refused' ? failure.message : reportOf(item).text, mine };
    // The shell also tells her when the phone couldn't keep her cake. It stays in the
    // outbox either way, until she has answered: she may close the app first.
    problems.tell(item, item.taker, problem, !hasDraft || item.failed.draft);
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

  /**
   * The same for a few fields of a cake. Her later changes to them start where this one did.
   * Returns what of it is still open: null when they speak for all of it.
   */
  function handOver(item: Item, change: FieldChange): FieldChange | null {
    steps.failed(item.id, change);
    let left: FieldChange | null = change;
    for (const next of pending().filter((other) => other.order > item.order && other.restOf !== item && rowOf(other.change) === rowOf(change))) {
      if (isFields(next.change)) next.change = { ...next.change, cake: { ...withoutHers(next.change.cake), ...hersOf(next.change) } };
      if (left && isFields(next.change)) {
        const later: FieldChange = next.change;
        const on = goOnFrom(later, left, isDeletedCake(change, item.failed));
        left = narrowed(left, (field) => !(field in later.was));
        if (on) {
          next.change = on;
          next.written = write(next);
        }
        // She went back to what was there before: nothing is left to do.
        else void close(next.id).then(() => tell(next, { kind: 'refused', message: explain({ code: 'closed' }) }));
      } else if (next.change.type === 'cake' && !isFields(next.change)) {
        next.change = { ...next.change, cake: withoutHers(next.change.cake) };
        next.written = write(next);
      }
    }
    // A recipe that took it over would never be saved with a value that the database refuses.
    void drafts.change(change.cake.id, (draft) => (takesAlong(change, draft) ? { ...draft, cake: withoutHers(draft.cake) } : draft));
    return left;

    function withoutHers(cake: ShownCake): ShownCake {
      const now = confirmed(cake.id) ?? change.was;
      return { ...cake, ...only({ ...change.was, ...now }, keysOf(change.was).filter((field) => sameField(cake, change.cake, field))) };
    }
  }

  /**
   * She deletes a cake as she saw it, with `item` in it. Without that one it is `known`, the cake
   * this phone knew. If the stored one is another by now, it isn't deleted, and she is told.
   */
  function expect(item: Item, known: ShownCake) {
    let below: ShownCake = known;
    for (const next of pending().filter((other) => other.order > item.order && rowOf(other.change) === rowOf(item.change))) {
      const { change } = next;
      if (change.type === 'cake') below = madeFrom(isFields(change) ? onVersion(below, hersOf(change)) : change.cake, next.id);
      else if (change.type === 'remove') {
        next.change = { ...change, from: below };
        // Undo shows it like that as well.
        const before = removed.get(below.id);
        if (before) removed.set(below.id, { ...before, cake: below });
        next.fresh = false;
        next.written = write(next);
      } else return;
    }
  }

  /**
   * What she changes in a few fields goes on the cake as it is by now: the one below it may have
   * failed, or have gone on another device's cake. `on`: the one that has just done that.
   */
  async function follow(row: string, on?: Item): Promise<void> {
    if (!row.startsWith('cakes/')) return;
    let below: ShownCake | undefined = on?.change.type === 'cake' ? on.change.cake : confirmed(row.slice('cakes/'.length));
    let before = on;
    const moved: Item[] = [];
    for (const next of pending().filter((other) => rowOf(other.change) === row && (!on || other.order > on.order))) {
      if (next.change.type === 'cake' && !isFields(next.change)) {
        [below, before] = [next.change.cake, next];
        continue;
      }
      // She deletes it and brings it back: then it is still this one.
      if (next.change.type === 'remove') continue;
      if (next.change.type === 'restore') {
        before = next;
        continue;
      }
      const change = below && isFields(next.change) ? onHers(next.change, below) : next.change;
      // What clashes stays as it is, and becomes a question when its turn comes.
      if (!below || !isFields(change) || clashing(change, below).length > 0) break;
      const cake: ShownCake = madeFrom(onVersion(below, hersOf(change)), before?.id);
      const isSame = sameCake(cake, change.cake);
      const isOn = before ? change.cake.after === before.id : versionOf(change.cake) === below.version;
      if (!isSame || !isOn) {
        next.change = { ...change, cake, merged: change.merged || !isSame };
        moved.push(next);
      }
      [below, before] = [cake, next];
    }
    if (moved.length > 0) emit();
    for (const next of moved) next.written = write(next);
    await Promise.all(moved.map((next) => next.written));
  }

  /** A value there that she has saved herself is none of the other device's. */
  function onHers(change: FieldChange, there: Cake): FieldChange {
    const mine = keysOf(change.was).filter((field) => own.get(`${rowOf(change)}/${field}`) === there[field]);
    return mine.every((field) => sameField(change.was, there, field)) ? change : { ...change, was: { ...change.was, ...only(there, mine) } };
  }

  /** The draft of a price that wasn't saved is kept for that price. */
  const takesAlong = (change: FieldChange, { source }: Draft) => isMenu(change) || source === 'edit';

  const changeDrafts = (cakeId: string, change: (cake: ShownCake) => ShownCake) =>
    drafts.change(cakeId, (draft) => ({ ...draft, cake: change(draft.cake) }));

  /** The question about a deleted cake is about these fields too. */
  async function join(asked: Item, change: FieldChange): Promise<void> {
    asked.change = joined(asked.change as FieldChange, change);
    if (problems.isTold(asked)) problems.remember(asked);
    emit();
    await keep(asked);
  }

  /** "Leave it deleted" is also about what is still on its way. */
  function leaveDeleted(id: string) {
    const item = itemOf(id);
    if (item && isDeletedCake(item.change, item.failed)) leftDeleted.set(rowOf(item.change), queue.at(-1)!.order);
  }

  /** Her cake as a draft, and only then the change marked as failed. */
  async function keep(item: Item): Promise<void> {
    const mine = cakeOf(item);
    if (mine && !isMenu(item.change)) item.failed!.draft = await drafts.keep(mine, item.id, item.at);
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
      contained(change).filter((id) => {
        const other = itemOf(id);
        return !other || speaksFor(change, other);
      }).forEach((id) => older.add(id));
      for (const other of queue) {
        const { change: open } = other;
        if (!other.failed || other === item || !isFields(open) || rowOf(open) !== rowOf(change)) continue;
        // Changed again since, or stored with the recipe: there is nothing to ask any more.
        const left = narrowed(open, (field) => (isFields(change)
          ? other.order > item.order || !(field in change.was) : !(saved && sameField(open.cake, cake, field))));
        if (!left) older.add(other.id);
        else if (left !== open) await narrow(other, left);
      }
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

  /** The question is only about the rest. */
  async function narrow(item: Item, change: Change): Promise<void> {
    item.change = change;
    if (problems.isTold(item)) problems.remember(item);
    emit();
    await write(item);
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
    for (const { change } of added.filter(({ failed }) => !failed)) {
      if (change.type === 'remove') ownDeletes.add(rowOf(change));
      else if (change.type === 'restore') ownDeletes.delete(rowOf(change));
    }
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
      const draft = cake && await drafts.keep(madeFrom(cake, id), id, new Date().toISOString());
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

  /** The cake with all she wants of it. Something later may still show a value from before that. */
  const nowOf = (id: string): ShownCake | undefined => {
    const cake = shown('cakes', id) as ShownCake | undefined;
    return cake && pending().reduce((now, { change }) => (isFields(change) && change.cake.id === id ? onVersion(now, hersOf(change)) : now), cake);
  };

  /** Only these fields, on the cake as it is shown now. `from`: the one she saw. */
  function addFields(from: ShownCake, was: Fields, fields: Fields, replaces?: string, taker?: Taker): Promise<SaveOutcome> {
    const id = crypto.randomUUID();
    const now = nowOf(from.id);
    const isOnNow = now !== undefined && keysOf(was).every((field) => sameField(now, was, field));
    // When she hasn't seen what is there now, it goes with the old version: the database refuses
    // that, and she is asked. After a restart a question may know more than this phone does.
    const under = now && now.version >= from.version ? now : steps.sound(from);
    const before: ShownCake = isOnNow ? now : asSeenAt(under, from);
    const cake: ShownCake = { ...before, ...fields };
    const change: FieldChange = { type: 'cake', cake, was, replaces, ...(!isOnNow && { merged: true }) };
    if (mayAdd()) {
      steps.again(change);
      if (isOnNow) steps.add({ id, before, change });
      // An unfinished recipe holds the whole cake: saving it later must not bring the old value back.
      const hers = hersOf(change);
      void drafts.change(cake.id, (draft) => (!takesAlong(change, draft) ? draft : {
        ...draft,
        cake: draft.source === 'edit' && steps.isAt(draft.cake, before)
          ? madeFrom(onVersion(draft.cake, hers), id) : onVersion(draft.cake, hers),
        ...(draft.base && { base: { ...draft.base, ...hers } }),
      }));
    }
    return add(change, nameOrNew(cake), taker, id);
  }

  /**
   * All she changed of a deleted cake, once `back` has brought it back. She was asked about it
   * together, but the price goes by itself again: whatever becomes of a text is no question
   * about the price. That comes last: then all of it is there.
   */
  function addBehind(back: string, change: FieldChange, taker?: Taker): Promise<SaveOutcome> {
    if (mayAdd()) steps.again(change);
    const [menu, price] = [narrowed(change, (field) => field !== 'myPrice'), narrowed(change, (field) => field === 'myPrice')];
    const outcomes = [menu, price].flatMap((part) => (part
      ? [add({ ...part, cake: madeFrom(part.cake, back) }, nameOrNew(part.cake), taker)] : []));
    return outcomes.at(-1)!;
  }

  /** `from` is the cake as it was when she began, or, for Undo, as the save returned it. */
  function changeFields(from: ShownCake, fields: Fields, taker?: Taker): Promise<SaveOutcome> {
    const nothing = (outcome: SaveOutcome) => Promise.resolve(outcome);
    // Whatever she wanted before, this is what she wants now.
    const answered = queue.filter((item) => item.failed && isFields(item.change) && rowOf(item.change) === `cakes/${from.id}`
      && keysOf(item.change.was).some((field) => field in fields));
    // Of a cake that is gone nobody knows what it holds, whatever the screen still shows.
    const now = answered.some(({ change, failed }) => isDeletedCake(change, failed)) ? undefined : nowOf(from.id);
    const whole = answered.filter(({ change }) => !narrowed(change as FieldChange, (field) => !(field in fields)));

    const was: Fields = {};
    for (const field of keysOf(fields)) {
      const isHers = now && (own.get(`cakes/${from.id}/${field}`) === now[field]
        || pending().some(({ change }) => isFields(change) && change.cake.id === from.id && field in change.was && sameField(change.cake, now, field)));
      // One that failed started from something else than her value.
      const failed = answered.map(({ change }) => change as FieldChange).find((change) => field in change.was && sameField(change.cake, from, field));
      const start = now && sameField(now, from, field) ? from : isHers ? now : failed?.was ?? steps.startOf(from, field);
      Object.assign(was, only(start, [field]));
    }
    const keys = keysOf(fields).filter((field) => !sameField(fields, now ?? from, field));
    // Whether a change of a deleted cake had arrived before, nobody knows: she can't take it back.
    const wanted = keys.filter((field) => !now || !sameField(fields, was, field));
    if (mayAdd()) {
      answered.filter((item) => !whole.includes(item)).forEach((item) => {
        void narrow(item, narrowed(item.change as FieldChange, (field) => !(field in fields))!);
      });
    }
    const drop = (items: Item[]) => Promise.all(items.map(async ({ id }) => {
      await close(id);
      await drafts.drop(from.id, id);
    }));
    if (wanted.length === 0) {
      if (mayAdd()) void drop(whole);
      // It is what she sees already. Or she took back what never arrived.
      if (now && keys.length === 0) return nothing({ kind: now.after !== undefined && (held || stuck) ? 'waiting' : 'saved', cake: now });
      return nothing({ kind: 'refused', message: explain({ code: 'closed' }) });
    }
    const [first, ...others] = whole;
    const outcome = addFields(from, only(was, wanted), only(fields, wanted), first?.id, taker);
    if (mayAdd()) void drop(others);
    return outcome;
  }

  /** Each promise settles after the first try, and never rejects. */
  const changes = {
    cake: (cake: ShownCake, taker?: Taker) => add({ type: 'cake', cake: steps.onNewest(cake) }, nameOrNew(cake), taker),

    /**
     * Only her price; the rest stays as it is stored. `from` is the cake as it was when
     * she began, or, for Undo, as the save returned it. When the price has changed since
     * then, the database refuses the old version, and she is asked.
     */
    price: (from: ShownCake, price: number | null): Promise<SaveOutcome> => changeFields(from, { myPrice: price }),

    /** The same for the switch, the weight and the description. An unfinished recipe gets them too. */
    menu: (from: ShownCake, fields: MenuFields, taker?: Taker): Promise<SaveOutcome> => changeFields(from, trimmed(fields), taker),

    /** Her version after all, over the one `changed-elsewhere` returned. */
    keepMine(mine: ShownCake, theirs: Cake | null, taker?: Taker): Promise<SaveOutcome> {
      const replaces = mine.after;
      // The answer to a question about a few fields is again only about those.
      const asked = queue.map(({ id, change }) => (id === replaces && isFields(change) ? change : undefined)).find(Boolean);
      const keys = keysOf(asked?.was ?? {});
      if (theirs && asked) return addFields(theirs, only(theirs, keys), only(mine, keys), replaces, taker);
      if (theirs) {
        const failed = replaces === undefined ? undefined : itemOf(replaces);
        return add(
          { type: 'cake', cake: recipeOn(mine, theirs), replaces }, nameOrNew(mine), taker,
          crypto.randomUUID(), failed && straightAfter(failed),
        );
      }
      // An unsaved recipe of a deleted cake goes on as another cake instead.
      if (!asked) return Promise.resolve({ kind: 'refused', message: explain({ code: 'closed' }) });
      // Deleted elsewhere: brought back first, and then hers over whatever that was (`finish`).
      const back = crypto.randomUUID();
      void add({ type: 'restore', kind: 'cakes', id: mine.id, over: true }, nameOrNew(mine), undefined, back);
      return addBehind(back, { ...asked, cake: bareCake(mine), replaces }, taker);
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
      dropped.delete(`${kind}/${id}`);
      if (kind === 'cakes' && from) {
        removed.set(id, { cake: from as ShownCake, index: view()!.cakes.findIndex((cake) => cake.id === id) });
      }
      return add({ type: 'remove', kind, id, from: from as ShownCake | Ingredient | null }, nameOf(kind, id));
    },

    restore(kind: Kind, id: string): Promise<SaveOutcome> {
      const before = kind === 'cakes' ? removed.get(id) : undefined;
      const back = crypto.randomUUID();
      const outcome = add({ type: 'restore', kind, id, ...before }, before?.cake.name ?? nameOf(kind, id), undefined, back);
      // What she was asked about because it was deleted goes on it now.
      const asked = queue.find((item) => rowOf(item.change) === `${kind}/${id}` && isDeletedCake(item.change, item.failed));
      const row = `${kind}/${id}`;
      const [open, gone] = [asked?.change as FieldChange | undefined, dropped.get(row)];
      const along = open && gone ? joined(open, gone) : open ?? gone;
      if (along && mayAdd()) {
        dropped.delete(row);
        void addBehind(back, { ...along, replaces: asked?.id });
      }
      return outcome;
    },
  };

  return {
    ...changes,

    /** The confirmed workspace with every change on its way on top. */
    view,
    state: () => state,
    reports: problems.reports,
    questions: () => problems.questions('price'),
    menuQuestions: () => problems.questions('menu') as readonly MenuQuestion[],
    askPrices: () => problems.ask('price'),
    askMenu: () => problems.ask('menu'),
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
      leaveDeleted(id);
      forget(id);
      await drafts.drop(cakeId, id);
      // Last, so that she is asked again if the app closes in between.
      if (!discarded) await outbox.close(id);
    },

    /** She closed a message, or keeps the other device's value. A draft stays. */
    dismiss(id: string): Promise<void> {
      leaveDeleted(id);
      return close(id);
    },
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
      else if (isFields(change)) {
        const question = questionOf(item);
        if (question) void changes.keepMine(question.mine, question.theirs);
        else void changeFields({ ...change.cake, ...change.was }, hersOf(change));
      }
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
        if (problems.isTold(item) && item.change.type === 'cake' && !isMenu(item.change) && !item.failed!.draft) await keep(item);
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

const trimmed = (fields: MenuFields): MenuFields => Object.fromEntries(
  Object.entries(fields).map(([field, value]) => [field, typeof value === 'string' ? value.trim() : value]));

const nameOrNew = (cake: Cake) => cake.name.trim() || 'a new cake';
