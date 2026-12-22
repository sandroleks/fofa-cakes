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
import { bareCake, type Cake, type Ingredient, type Settings, type ShownCake } from '../domain/types';
import type { Result } from './changes';
import { confirm, lay, rowOf, type Change, type Kind } from './layers';
import type { Entry, Failure, Finished, Outbox } from './outbox';
import {
  brokenReport, explain, refusedByServer, reportOf, type Report, type SaveOutcome, type SaveProblem,
} from './reports';
import type { Workspace } from './workspace';

/** Tells the screen about a problem, now or later. False when nobody is there any more. */
export type Take = (problem: SaveProblem) => boolean;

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
  /** It hasn't had to wait yet, so its first try is a plain write. */
  fresh: boolean;
  /** It may have reached the database, so a newer change can't take its place. */
  sent: boolean;
  kept: boolean;
  /** Settles when it has been written to this phone, or can't be. */
  written: Promise<unknown>;
  callers: ((outcome: SaveOutcome) => void)[];
  take?: Take;
  /** The shell tells her that it failed. */
  reported: boolean;
}

/** The failed changes a cake change was made from. It contains them. */
const madeFrom = ({ change }: Entry): (string | undefined)[] =>
  (change.type === 'cake' ? [change.cake.after, change.replaces] : []);

/** Whether a failed change no longer matters once `newer` has an outcome. */
function supersedes(newer: Item, older: Item): boolean {
  if (!older.failed || newer.order <= older.order || rowOf(newer.change) !== rowOf(older.change)) return false;
  return newer.change.type === 'cake' ? madeFrom(newer).includes(older.id) : older.change.type !== 'cake';
}

export type Saver = ReturnType<typeof createSaver>;

export function createSaver(queryClient: QueryClient, key: QueryKey, send: Send, options: SaverOptions) {
  const { outbox, drafts, owner, limit = 15_000 } = options;
  /** In the order made. A failed one stays until she has seen the message. */
  let queue: Item[] = [];
  const finished = new Map<string, Finished>();
  let broken: Report[] = [];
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
  let reports: readonly Report[] = [];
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
    reports = [...broken, ...queue.filter((item) => item.reported).map(reportOf)];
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

  async function write(item: Item): Promise<void> {
    // Not one that was closed meanwhile, or it would come back.
    if (discarded || !queue.includes(item)) return;
    const { id, order, at, name, change, failed } = item;
    const kept = await outbox.put({ id, order, at, name, change, failed });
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
  function add(change: Change, name: string, take?: Take, id: string = crypto.randomUUID()): Promise<SaveOutcome> {
    return new Promise((resolve) => {
      const mayAdd = allowed && !stopped;
      const older = mayAdd ? replaceable(change) : undefined;
      const item: Item = {
        id, name, take, at: new Date().toISOString(),
        order: older?.order ?? Math.max(Date.now(), (queue.at(-1)?.order ?? 0) + 1),
        change: older ? { ...change, from: (older.change as { from: unknown }).from } as Change : change,
        callers: [...(older?.callers ?? []), resolve],
        fresh: sending && !stuck && pending().every((other) => other.fresh),
        sent: false, kept: true, written: Promise.resolve(), reported: false,
      };
      queue = older ? queue.map((other) => (other === older ? item : other)) : [...queue, item];
      if (!mayAdd) {
        void fail(item, { kind: 'refused', message: explain(null) });
        return;
      }
      // The older one leaves the phone only once this one is on it.
      item.written = write(item).then(() => (older && item.kept ? outbox.remove(older.id) : undefined));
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
      if (found.finished) return settle(item, { kind: 'saved', version: found.finished.version });
      // It failed there, and she has seen the message.
      queue = queue.filter((other) => other !== item);
      emit();
      tell(item, { kind: 'refused', message: explain({ code: 'closed' }) });
      void queryClient.invalidateQueries({ queryKey: key });
      return true;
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
      const outcome = await send(withVersion(item.change), !item.fresh, signal).catch((problem: unknown): Outcome =>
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
    else await fail(item, outcome);
    void queryClient.invalidateQueries({ queryKey: key });
    return true;
  }

  /** Puts an answer into the confirmed copy. A fetch that started before it would bring the old value back. */
  async function accept({ change, at }: Item, result: Result): Promise<void> {
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData<Workspace>(key, (old) => old && confirm(old, change, at, result));
  }

  async function finish(item: Item, result: Extract<Result, { kind: 'saved' }>): Promise<void> {
    const done = { version: result.version, at: Date.now() };
    finished.set(item.id, done);
    await outbox.finish(item.id, done);
    await accept(item, result);
    queue = queue.filter((other) => other !== item);
    emit();
    await clearOlder(item);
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
    if (failure.kind === 'refused') startOver(item);
    emit();
    if (!discarded) {
      await keep(item);
      if (!mine || item.failed.draft) await clearOlder(item);
    }
    const problem: SaveProblem = failure.kind === 'changed-elsewhere' && mine
      ? { kind: failure.kind, mine, theirs: failure.theirs as Cake | null }
      : { kind: 'refused', message: failure.kind === 'refused' ? failure.message : reportOf(item).text, mine };
    // The shell also tells her when the phone couldn't keep her cake.
    if (take(item, problem) && (!mine || item.failed.draft)) await close(item);
    else {
      item.reported = true;
      emit();
    }
    tell(item, problem);
  }

  /** The next change to the row started from a value that never arrived. It takes over the one before. */
  function startOver(item: Item) {
    const next = queue.find((other) => other.order > item.order && !other.failed && rowOf(other.change) === rowOf(item.change));
    if (!next || !('from' in next.change) || !('from' in item.change)) return;
    next.change = { ...next.change, from: item.change.from } as Change;
    next.written = write(next);
  }

  /** Her cake as a draft, and only then the change marked as failed. */
  async function keep(item: Item): Promise<void> {
    const mine = cakeOf(item);
    if (mine) item.failed!.draft = await drafts.keep(mine, item.id, item.at);
    await write(item);
  }

  /** What `item` contains, or makes pointless, needs no message or draft of its own. */
  async function clearOlder(item: Item): Promise<void> {
    for (const older of queue.filter((other) => supersedes(item, other))) await close(older);
    if (item.change.type !== 'cake') return;
    for (const id of madeFrom(item)) if (id) await drafts.drop(item.change.cake.id, id);
  }

  async function close(item: Item): Promise<void> {
    queue = queue.filter((other) => other !== item);
    emit();
    await outbox.remove(item.id);
  }

  const tell = (item: Item, outcome: SaveOutcome) => item.callers.forEach((caller) => caller(outcome));

  /** A screen that fails to take a problem hasn't taken it. */
  function take(item: Item, problem: SaveProblem): boolean {
    try {
      return item.take?.(problem) ?? false;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  /** Reads what was kept on this phone, and tries again next time if it can't. */
  const read = () => (reading ??= (async () => {
    const stored = await outbox.load();
    if (discarded) return;
    unreadable = stored === null;
    if (stored) {
      stored.finished.forEach((result, id) => finished.set(id, result));
      const earlier = stored.entries
        .filter((entry) => !queue.some((item) => item.id === entry.id))
        .map((entry): Item => ({
          ...entry, fresh: false, sent: true, kept: true, written: Promise.resolve(), callers: [], reported: Boolean(entry.failed),
        }));
      if (earlier.length > 0) queue.forEach((item) => { item.fresh = false; });
      queue = [...earlier, ...queue].sort((a, b) => a.order - b.order);
      emit();
      broken = await Promise.all(stored.broken.map(async ({ id, name, cake }) => {
        const draft = cake && await drafts.keep({ ...cake, after: id }, id, new Date().toISOString());
        return brokenReport(id, name, draft ? cake.id : undefined);
      }));
    }
    ready = true;
    emit();
    if (unreadable) reading = undefined;
  })());

  const itemOf = (id: string) => queue.find((item) => item.id === id);
  const shown = (kind: Kind, id: string) => view()?.[kind].find((item) => item.id === id);
  const nameOf = (kind: Kind, id: string) => shown(kind, id)?.name ?? (kind === 'cakes' ? 'a cake' : 'an ingredient');

  /** Each promise settles after the first try, and never rejects. */
  const changes = {
    cake: (cake: ShownCake, onProblem?: Take) => add({ type: 'cake', cake }, nameOrNew(cake), onProblem),

    /** Her version after all, over the one `changed-elsewhere` returned. */
    keepMine(mine: ShownCake, theirs: Cake | null, onProblem?: Take): Promise<SaveOutcome> {
      const cake = bareCake(mine);
      const replaces = mine.after;
      if (theirs) return add({ type: 'cake', cake: { ...cake, version: theirs.version }, replaces }, nameOrNew(mine), onProblem);
      // Deleted elsewhere: brought back first, and then hers over whatever that was.
      const back = crypto.randomUUID();
      void add({ type: 'restore', kind: 'cakes', id: mine.id, over: true }, nameOrNew(mine), undefined, back);
      return add({ type: 'cake', cake: { ...cake, after: back }, replaces }, nameOrNew(mine), onProblem);
    },

    ingredient: (item: Ingredient) => add(
      { type: 'ingredient', item, from: (shown('ingredients', item.id) as Ingredient | undefined) ?? null }, item.name.trim(),
    ),

    settings: (settings: Settings) => add(
      { type: 'settings', settings, from: view()?.settings ?? settings }, 'Settings',
    ),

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
    /** What the shell tells her: failures that no screen took. */
    reports: () => reports,
    subscribe(listener: () => void) {
      listeners.add(listener);
      const unsubscribe = queryClient.getQueryCache().subscribe(listener);
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    },

    /** She closed a message, or keeps the other device's value. A draft stays. */
    async dismiss(id: string): Promise<void> {
      broken = broken.filter((report) => report.id !== id);
      emit();
      const item = itemOf(id);
      if (item) await close(item);
      else await outbox.remove(id);
    },
    /** She wants her value after all: the same change once more, over what is there now. */
    async insist(id: string): Promise<void> {
      const item = itemOf(id);
      if (!item || !allowed) return;
      const { change } = item;
      if (change.type === 'ingredient') void changes.ingredient(change.item);
      else if (change.type === 'settings') void changes.settings(change.settings);
      else if (change.type === 'remove') void changes.remove(change.kind, change.id);
      // The new one is on the phone before the old one goes.
      await Promise.all(queue.map((other) => other.written));
      await close(item);
    },

    /** Reads the outbox and begins. Safe to call again, also after `stop`. */
    async start(): Promise<void> {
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
        if (item.reported && item.change.type === 'cake' && !item.failed!.draft) await keep(item);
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
