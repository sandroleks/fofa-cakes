// How a change is saved. Every change goes into an outbox on this phone, is shown,
// and is then sent, one at a time and in order, until the database has answered.
//
// The cached workspace only ever holds what the database confirmed; the changes
// in the outbox are laid over it. So a refused change simply drops its layer, and
// a refetch can't bring an old value back. `decide` alone says what becomes of a
// change.
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { sameCake } from '../domain/recipe';
import { bareCake, type Cake, type Ingredient, type Settings, type ShownCake } from '../domain/types';
import type { Kind, SaveResult } from './changes';
import { withLimit } from './limit';
import type { Change, Entry, Finished, Outbox } from './outbox';
import { isCake, isObject } from './shape';
import type { Workspace } from './workspace';

/** `waiting`: there was no clear answer. It is kept, shown, and sent again. */
export type Sent = { kind: 'saved' } | { kind: 'waiting' };
export type CakeOutcome =
  | { kind: 'saved'; version: number }
  /** `theirs` is null when the cake was deleted elsewhere. `mine` can go to `keepMine`. */
  | { kind: 'changed-elsewhere'; theirs: Cake | null; mine: ShownCake }
  | { kind: 'waiting' };

export interface Changes {
  cake(cake: ShownCake): Promise<CakeOutcome>;
  /** Her version after all, over the one `changed-elsewhere` returned. */
  keepMine(cake: ShownCake, theirs: Cake | null): Promise<CakeOutcome>;
  ingredient(item: Ingredient): Promise<Sent>;
  settings(settings: Settings): Promise<Sent>;
  remove(kind: Kind, id: string): Promise<Sent>;
  restore(kind: Kind, id: string): Promise<Sent>;
}

/** The database calls behind the changes. */
export interface Api {
  load(): Promise<Workspace>;
  cake(cake: Cake): Promise<SaveResult>;
  ingredient(item: Ingredient): Promise<void>;
  settings(settings: Settings): Promise<void>;
  remove(kind: Kind, id: string): Promise<void>;
  restore(kind: Kind, id: string): Promise<void>;
}

export interface SaveState {
  kind: 'idle' | 'saving' | 'waiting';
  /** What the changes on their way are about. */
  names: string[];
  /** False when one of them couldn't be written to this phone. */
  kept: boolean;
}

export interface SaverOptions {
  outbox: Outbox;
  drafts: {
    find(cakeId: string): Promise<{ changedAt: string } | undefined>;
    keep(cake: ShownCake): Promise<boolean>;
  };
  /** Whether the signed-in user is still the one these changes belong to. */
  owner(): Promise<boolean>;
  /** How long one change may take before its outcome counts as unknown. */
  limit?: number;
  /** Called after each change that was saved. */
  onSaved?(): void;
}

export interface Saver extends Changes {
  /** The cached workspace with every waiting change on top. */
  view(): Workspace | undefined;
  subscribe(listener: () => void): () => void;
  state(): SaveState;
  /** Names of changes that failed with no caller to tell. */
  problems(): readonly string[];
  dismiss(): void;
  /** Reads the outbox and begins. Safe to call again after `stop`. */
  start(): Promise<void>;
  /** Sends and writes nothing more. Waiting changes stay on the phone. */
  stop(): void;
  /** Whether she may make new changes. */
  setAllowed(allowed: boolean): void;
  /** Whether changes may be sent. `held` says that she should be told they wait. */
  setSending(sending: boolean, held?: boolean): void;
  /** Try again now. */
  kick(): void;
  /** She signed out: forgets every waiting change. */
  discard(): Promise<void>;
}

/** The text for a failed save. */
export function explain(problem: unknown): string {
  return refusedByServer(problem)
    ? 'Couldn’t save. Nothing was changed.'
    : 'Not saved yet. Check your connection and try again.';
}

/** A code means the database or API answered and said no. */
const refusedByServer = (problem: unknown) =>
  typeof problem === 'object' && problem !== null && 'code' in problem && Boolean(problem.code);

type Apply = (workspace: Workspace) => Workspace;

/** Replaces the cake with the same id, or adds it at `index` (the end by default). */
function putCake(workspace: Workspace, cake: Cake, index = workspace.cakes.length): Workspace {
  const cakes = [...workspace.cakes];
  const found = cakes.findIndex((item) => item.id === cake.id);
  if (found === -1) cakes.splice(index, 0, cake);
  else cakes[found] = cake;
  return { ...workspace, cakes };
}

function dropCake(workspace: Workspace, id: string): Workspace {
  return { ...workspace, cakes: workspace.cakes.filter((cake) => cake.id !== id) };
}

/** As the database will store it. A new one goes where its name puts it. */
function putIngredient(workspace: Workspace, item: Ingredient): Workspace {
  const stored = { ...item, name: item.name.trim(), note: item.note.trim(), deletedAt: null };
  const old = workspace.ingredients.find((other) => other.id === item.id);
  if (old) {
    const next = { ...stored, legacyId: old.legacyId };
    return { ...workspace, ingredients: workspace.ingredients.map((other) => (other === old ? next : other)) };
  }
  const ingredients = [...workspace.ingredients];
  const after = ingredients.findIndex((other) => other.name.localeCompare(stored.name) > 0);
  ingredients.splice(after === -1 ? ingredients.length : after, 0, stored);
  return { ...workspace, ingredients };
}

function markIngredient(workspace: Workspace, id: string, deletedAt: string | null): Workspace {
  return {
    ...workspace,
    ingredients: workspace.ingredients.map((item) => (item.id === id ? { ...item, deletedAt } : item)),
  };
}

/** Which row a change is about. */
function rowOf(change: Change): string {
  switch (change.type) {
    case 'cake': return `cakes/${change.cake.id}`;
    case 'ingredient': return `ingredients/${change.item.id}`;
    case 'settings': return 'settings';
    default: return `${change.kind}/${change.id}`;
  }
}

type Outcome =
  | { kind: 'saved'; version?: number }
  | { kind: 'changed'; theirs: Cake | null }
  | { kind: 'refused'; problem: unknown }
  | { kind: 'unknown' };

/** One caller waiting to hear. `tell` is false when nobody is listening any more. */
type Waiter = (outcome: Outcome, change: Change) => boolean;

interface Item extends Entry {
  shown: boolean;
  /** Tried without a clear answer. */
  stuck: boolean;
  kept: boolean;
  /** Settles when it has been written to the phone, or can't be. */
  written: Promise<void>;
  waiters: Waiter[];
}

/**
 * The promise a caller gets, which knows whether anyone listens to it. So a
 * failure that no screen handles still reaches her.
 */
function promised<T>() {
  let settle!: (value: T) => void;
  let fail!: (problem: unknown) => void;
  const real = new Promise<T>((resolve, reject) => { settle = resolve; fail = reject; });
  real.catch(() => {});
  let heard = false;
  let settled = false;
  const promise: Promise<T> = {
    then: (onValue, onProblem) => {
      heard = true;
      return real.then(onValue, onProblem);
    },
    catch: (onProblem) => {
      heard = true;
      return real.catch(onProblem);
    },
    finally: (done) => real.finally(done),
    [Symbol.toStringTag]: 'Promise',
  };
  return {
    promise,
    /** True when this call is what the caller hears. */
    finish(how: { value: T } | { problem: unknown }): boolean {
      const told = heard && !settled;
      settled = true;
      if ('value' in how) settle(how.value);
      else fail(how.problem);
      return told;
    },
  };
}

export function createSaver(
  queryClient: QueryClient, key: QueryKey, api: Api, options: SaverOptions,
): Saver {
  const { outbox, drafts, owner, limit = 15_000 } = options;
  let queue: Item[] = [];
  const finished = new Map<string, Finished>();
  let problems: string[] = [];
  let allowed = false;
  let sending = false;
  let held = false;
  let stopped = false;
  /** She signed out: nothing may be written back. */
  let discarded = false;
  let draining = false;
  let loading: Promise<void> | undefined;
  let loaded = false;
  let order = 0;
  let revision = 0;
  let state: SaveState = { kind: 'idle', names: [], kept: true };
  let seen: { base: Workspace; revision: number; view: Workspace } | undefined;
  const listeners = new Set<() => void>();
  /** Cakes deleted during this visit, so that Undo can show them at once. */
  const removed = new Map<string, { cake: ShownCake; index: number }>();

  function emit() {
    revision += 1;
    const waiting = held || queue.some((item) => item.stuck);
    state = {
      kind: queue.length === 0 ? 'idle' : waiting ? 'waiting' : 'saving',
      names: [...new Set(queue.map((item) => item.name))],
      kept: queue.every((item) => item.kept),
    };
    listeners.forEach((listener) => listener());
  }

  /**
   * The version a cake is sent with. A marked copy takes the version its change
   * got; with no stored result it keeps the old one, which the database refuses
   * if anyone else saved in between. No version is ever guessed.
   */
  function settled(cake: ShownCake): number {
    const result = cake.after === undefined ? undefined : finished.get(cake.after);
    return result?.cakeId === cake.id ? result.version : cake.version;
  }

  /** How a waiting change looks. */
  function layer(item: Item): Apply {
    const { change } = item;
    const marked = (cake: ShownCake) => ({ ...cake, version: settled(cake), after: item.id });
    switch (change.type) {
      case 'cake': return (workspace) => putCake(workspace, marked(change.cake));
      case 'ingredient': return (workspace) => putIngredient(workspace, change.item);
      case 'settings': return (workspace) => ({ ...workspace, settings: change.settings });
      case 'remove': return (workspace) => (change.kind === 'cakes'
        ? dropCake(workspace, change.id) : markIngredient(workspace, change.id, item.at));
      case 'restore': return (workspace) => {
        if (change.kind === 'ingredients') return markIngredient(workspace, change.id, null);
        return change.cake ? putCake(workspace, marked(change.cake), change.index) : workspace;
      };
    }
  }

  function view(): Workspace | undefined {
    const base = queryClient.getQueryData<Workspace>(key);
    if (!base) return undefined;
    if (seen?.base !== base || seen.revision !== revision) {
      seen = {
        base, revision,
        view: queue.filter((item) => item.shown).reduce((workspace, item) => layer(item)(workspace), base),
      };
    }
    return seen.view;
  }

  const entryOf = ({ id, order, at, name, sent, change }: Item): Entry => ({ id, order, at, name, sent, change });

  async function write(item: Item): Promise<void> {
    if (discarded) return;
    const kept = await outbox.put(entryOf(item));
    if (item.kept !== kept) {
      item.kept = kept;
      emit();
    }
  }

  function show(item: Item) {
    if (item.shown) return;
    item.shown = true;
    emit();
  }

  /** Puts it in the queue, writes it, shows it, and lets the queue move. */
  function add(change: Change, name: string, waiter: Waiter, id: string = crypto.randomUUID()) {
    order = Math.max(Date.now(), order + 1);
    let entry: Change = change;
    let waiters = [waiter];
    const last = queue.findLast((item) => rowOf(item.change) === rowOf(change));
    if (last && !last.sent) {
      const old = last.change;
      if ((old.type === 'ingredient' || old.type === 'settings') && old.type === change.type) {
        // Nothing needs to come before these, so the newer takes the older's place.
        last.change = change;
        last.name = name;
        last.waiters.push(waiter);
        last.written = write(last);
        emit();
        return;
      }
      // Only when the newer was made from the older, so that it contains it. It
      // goes to the end: its recipe may use an ingredient added since.
      if (old.type === 'cake' && change.type === 'cake' && !old.revive && change.cake.after === last.id) {
        entry = { ...change, cake: { ...change.cake, version: old.cake.version, after: old.cake.after } };
        waiters = [...last.waiters, waiter];
        queue = queue.filter((item) => item !== last);
      }
    }
    const item: Item = {
      id, order, at: new Date().toISOString(), name, sent: false, change: entry,
      shown: false, stuck: false, kept: true, written: Promise.resolve(), waiters,
    };
    queue = [...queue, item];
    // The newer is written before the older goes: a crash in between loses nothing.
    item.written = write(item).then(() =>
      (last && !queue.includes(last) && item.kept ? outbox.remove(last.id) : undefined));
    // A replacement is shown at once, so the older doesn't vanish from the screen.
    if (waiters.length > 1) show(item);
    else {
      void Promise.race([item.written, new Promise((resolve) => setTimeout(resolve, 100))]).then(() => show(item));
    }
    emit();
    void drain();
  }

  /** Sends one change. `alive` stops a request that was already given up on from going on. */
  async function send(item: Item, alive: () => void): Promise<Outcome> {
    const { change } = item;
    const found = async (id: string) => {
      const workspace = await api.load();
      alive();
      return workspace.cakes.find((cake) => cake.id === id);
    };
    switch (change.type) {
      case 'cake': {
        let { cake } = change;
        // Brought back only if it is still deleted. If someone else did that
        // first, her old version is sent, and the database refuses it properly.
        if (change.revive && !(await found(cake.id))) {
          await api.restore('cakes', cake.id);
          alive();
          const back = await found(cake.id);
          if (!back) throw new Error('The cake is not back yet.');
          // Kept at once: a second try must not adopt a later edit made elsewhere.
          cake = { ...bareCake(cake), version: back.version };
          item.change = { type: 'cake', cake };
          await write(item);
          alive();
        }
        const result = await api.cake({ ...bareCake(cake), version: settled(cake) });
        return result.kind === 'saved' ? result : { kind: 'changed', theirs: result.theirs };
      }
      case 'ingredient': await api.ingredient(change.item); break;
      case 'settings': await api.settings(change.settings); break;
      case 'remove': await api.remove(change.kind, change.id); break;
      case 'restore': {
        await api.restore(change.kind, change.id);
        alive();
        if (change.kind !== 'cakes') break;
        const back = await found(change.id);
        // Its new version counts for later edits only if it is still the cake
        // she deleted, not one the other phone has changed since.
        const hers = back && change.cake && sameCake(back, change.cake);
        return { kind: 'saved', version: hers ? back.version : undefined };
      }
    }
    return { kind: 'saved' };
  }

  /** One try. Whatever isn't a clear answer, for the right account, is "unknown". */
  async function attempt(item: Item): Promise<Outcome> {
    const unknown: Outcome = { kind: 'unknown' };
    let givenUp = false;
    const alive = () => {
      if (givenUp || stopped) throw new Error('Given up.');
    };
    const work = async (): Promise<Outcome> => {
      if (!(await owner())) return unknown;
      alive();
      const outcome = await send(item, alive).catch((problem: unknown): Outcome =>
        (refusedByServer(problem) ? { kind: 'refused', problem } : unknown));
      // The account may have changed while the request was out.
      return (await owner()) ? outcome : unknown;
    };
    const outcome = await withLimit(work(), unknown, limit);
    givenUp = true;
    return outcome;
  }

  /** Nobody was there to hear it: keep a cake as a draft, and say so. */
  async function report(name: string, cake: ShownCake | undefined, at: string): Promise<void> {
    if (discarded) return;
    if (cake) {
      // A draft made since is built on the change, and must not be written over.
      const draft = await drafts.find(cake.id);
      if (!draft || draft.changedAt < at) await drafts.keep(cake);
    }
    problems = [...problems, name];
    emit();
  }

  /** The only place that says what becomes of a change. False when it stays. */
  async function decide(item: Item, outcome: Outcome): Promise<boolean> {
    const { change } = item;
    if (outcome.kind === 'unknown') {
      item.stuck = true;
      // Everything behind it waits too.
      for (const other of queue) {
        for (const tell of other.waiters) tell(outcome, other.change);
      }
      emit();
      return false;
    }

    let confirmed: Apply | undefined;
    if (outcome.kind === 'saved') {
      const { version } = outcome;
      const stored = change.type === 'cake' || change.type === 'restore' ? change.cake : undefined;
      if (stored && version !== undefined) {
        const result = { cakeId: stored.id, version, at: Date.now() };
        finished.set(item.id, result);
        // Before the change leaves the outbox: a crash in between sends it again.
        await outbox.finish(item.id, result);
        confirmed = (workspace) => putCake(workspace, { ...bareCake(stored), version },
          change.type === 'restore' ? change.index : undefined);
      } else if (!(change.type === 'restore' && change.kind === 'cakes')) {
        // A restored cake without a known version comes with the refresh.
        confirmed = layer(item);
      }
    } else if (outcome.kind === 'changed' && change.type === 'cake') {
      const { theirs } = outcome;
      confirmed = (workspace) => (theirs ? putCake(workspace, theirs) : dropCake(workspace, change.cake.id));
    }
    if (change.type === 'remove' && outcome.kind === 'refused') removed.delete(change.id);

    if (confirmed) {
      // A fetch that started before this answer would bring the old value back.
      await queryClient.cancelQueries({ queryKey: key });
      if (stopped) return false;
      queryClient.setQueryData<Workspace>(key, (old) => old && confirmed(old));
    }
    queue = queue.filter((other) => other !== item);
    emit();
    await outbox.remove(item.id);
    if (discarded) return false;

    let heard = false;
    for (const tell of item.waiters) heard = tell(outcome, change) || heard;
    if (!heard && outcome.kind !== 'saved') {
      await report(item.name, change.type === 'cake' ? change.cake : undefined, item.at);
    }
    void queryClient.invalidateQueries({ queryKey: key });
    if (outcome.kind === 'saved') options.onSaved?.();
    return true;
  }

  async function drain(): Promise<void> {
    if (draining || !loaded) return;
    draining = true;
    try {
      while (!stopped && sending && queue.length > 0) {
        const item = queue[0]!;
        // From here on it may reach the database, so it is no longer replaced.
        const first = !item.sent;
        item.sent = true;
        await item.written;
        if (first) await write(item);
        show(item);
        const outcome = await attempt(item);
        // `stop` or `discard` may have come in between.
        if (stopped || !queue.includes(item)) break;
        if (!(await decide(item, outcome))) break;
      }
    } finally {
      draining = false;
    }
  }

  async function load(): Promise<void> {
    const stored = await outbox.load();
    stored.finished.forEach((result, id) => finished.set(id, result));
    const earlier: Item[] = stored.entries.map((entry) => ({
      ...entry, shown: true, stuck: false, kept: true, written: Promise.resolve(), waiters: [],
    }));
    queue = [...earlier, ...queue.filter((item) => !earlier.some((other) => other.id === item.id))];
    order = Math.max(order, ...queue.map((item) => item.order));
    emit();
    for (const { id, value } of stored.broken) {
      const cake = isObject(value) && isObject(value.change) && isObject(value.change.cake)
        ? value.change.cake : undefined;
      // Kept as a draft whatever its shape, as long as it can be found again.
      const usable = cake && typeof cake.id === 'string' && typeof cake.name === 'string';
      const draft = usable ? (isCake(cake) ? cake : cake as unknown as ShownCake) : undefined;
      if (draft && !(await drafts.find(draft.id)) && !(await drafts.keep(draft))) continue;
      // '' when nothing can be said about what it was.
      problems = [...problems, draft?.name ?? ''];
      await outbox.remove(id);
      emit();
    }
    loaded = true;
  }

  function change<T>(
    make: () => { change: Change; name: string }, result: (outcome: Outcome, change: Change) => T,
    refusedAs?: ShownCake,
  ): Promise<T> {
    const { promise, finish } = promised<T>();
    const waiter: Waiter = (outcome, sent) =>
      finish(outcome.kind === 'refused' ? { problem: outcome.problem } : { value: result(outcome, sent) });
    const made = make();
    if (allowed && !stopped) add(made.change, made.name, waiter);
    else {
      // Later, when the caller has had the chance to listen.
      setTimeout(() => {
        const told = finish({ problem: new Error('No connection to save with.') });
        if (!told) void report(made.name, refusedAs, new Date().toISOString());
      });
    }
    return promise;
  }

  const cakeOutcome = (outcome: Outcome, sent: Change): CakeOutcome => {
    if (outcome.kind === 'saved') return { kind: 'saved', version: outcome.version! };
    if (outcome.kind === 'changed') {
      return { kind: 'changed-elsewhere', theirs: outcome.theirs, mine: (sent as { cake: ShownCake }).cake };
    }
    return { kind: 'waiting' };
  };
  const sentOutcome = (outcome: Outcome): Sent => ({ kind: outcome.kind === 'saved' ? 'saved' : 'waiting' });
  const nameOf = (kind: Kind, id: string) =>
    view()?.[kind].find((item) => item.id === id)?.name ?? (kind === 'cakes' ? 'a cake' : 'an ingredient');

  return {
    view,
    state: () => state,
    problems: () => problems,
    dismiss() {
      problems = [];
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      const unsubscribe = queryClient.getQueryCache().subscribe(listener);
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    },

    async start() {
      stopped = false;
      await (loading ??= load());
      // Not awaited: a request may take its whole limit.
      void drain();
    },
    stop() {
      stopped = true;
      for (const item of queue) {
        for (const tell of item.waiters) tell({ kind: 'unknown' }, item.change);
      }
    },
    setAllowed(next) {
      allowed = next;
    },
    setSending(next, isHeld = false) {
      const changed = held !== isHeld;
      sending = next;
      held = isHeld;
      if (changed) emit();
      if (sending) void drain();
    },
    kick: () => void drain(),
    async discard() {
      discarded = true;
      stopped = true;
      await loading;
      queue = [];
      emit();
      await outbox.clear();
    },

    cake: (cake) => change(() => ({ change: { type: 'cake', cake }, name: cake.name }), cakeOutcome, cake),
    keepMine(cake, theirs) {
      const mine: ShownCake = { ...bareCake(cake), version: theirs?.version ?? cake.version };
      return change(
        () => ({ change: { type: 'cake', cake: mine, revive: theirs === null }, name: mine.name }),
        cakeOutcome, mine,
      );
    },
    ingredient: (item) => change(() => ({ change: { type: 'ingredient', item }, name: item.name.trim() }), sentOutcome),
    settings: (settings) => change(() => ({ change: { type: 'settings', settings }, name: 'Settings' }), sentOutcome),

    remove(kind, id) {
      return change(() => {
        const shown = kind === 'cakes' ? view()?.cakes ?? [] : [];
        const index = shown.findIndex((cake) => cake.id === id);
        if (index !== -1) removed.set(id, { cake: shown[index]!, index });
        return { change: { type: 'remove', kind, id }, name: nameOf(kind, id) };
      }, sentOutcome);
    },

    restore(kind, id) {
      return change(() => {
        const stash = kind === 'cakes' ? removed.get(id) : undefined;
        return {
          change: { type: 'restore', kind, id, cake: stash?.cake, index: stash?.index },
          name: stash?.cake.name ?? nameOf(kind, id),
        };
      }, sentOutcome);
    },
  };
}
