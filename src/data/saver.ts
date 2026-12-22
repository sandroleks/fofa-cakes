// Saving with the change on screen at once. The cached workspace only ever holds
// what the database confirmed; changes still on their way are laid over it. So a
// failed save simply drops its layer, and a refetch can't bring an old value back.
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { Cake, Ingredient, Settings } from '../domain/types';
import type { Kind, SaveResult } from './changes';
import type { Workspace } from './workspace';

export interface Changes {
  cake(cake: Cake): Promise<SaveResult>;
  ingredient(item: Ingredient): Promise<void>;
  settings(settings: Settings): Promise<void>;
  remove(kind: Kind, id: string): Promise<void>;
  restore(kind: Kind, id: string): Promise<void>;
}

/** The database calls behind the changes. */
export interface Api extends Changes {
  load(): Promise<Workspace>;
}

export interface Saver extends Changes {
  /** The cached workspace with every change that is still on its way. */
  view(): Workspace | undefined;
  subscribe(listener: () => void): () => void;
  /** Resolves when nothing is waiting to be saved. */
  idle(): Promise<void>;
  /** Sends nothing more and writes nothing more to the cache. */
  close(): void;
}

/** The text for a failed save. */
export function explain(problem: unknown): string {
  // A code means the database or API answered, so the connection isn't the cause.
  const refused = typeof problem === 'object' && problem !== null && 'code' in problem && Boolean(problem.code);
  return refused ? 'Couldn’t save. Nothing was changed.' : 'Not saved yet. Check your connection and try again.';
}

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

export function createSaver(queryClient: QueryClient, key: QueryKey, api: Api): Saver {
  let pending: { apply: Apply }[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  let closed = false;
  let seen: { base: Workspace; pending: typeof pending; view: Workspace } | undefined;
  const listeners = new Set<() => void>();
  /** Per cake with saves waiting: how many, and which version each one turned into which. */
  const versions = new Map<string, { waiting: number; next: Map<number, number> }>();
  /** Cakes deleted during this visit, so that Undo can show them at once. */
  const removed = new Map<string, { cake: Cake; index: number }>();

  const emit = () => listeners.forEach((listener) => listener());

  function view(): Workspace | undefined {
    const base = queryClient.getQueryData<Workspace>(key);
    if (!base) return undefined;
    if (seen?.base !== base || seen.pending !== pending) {
      seen = { base, pending, view: pending.reduce((workspace, layer) => layer.apply(workspace), base) };
    }
    return seen.view;
  }

  /** Keeps the version notes of a cake while anything of it is waiting. */
  function hold(id: string) {
    const record = versions.get(id) ?? { waiting: 0, next: new Map<number, number>() };
    versions.set(id, record);
    record.waiting += 1;
    const release = () => {
      record.waiting -= 1;
      if (record.waiting === 0) versions.delete(id);
    };
    return { record, release };
  }

  /** Lays the change over the cache now, and sends it after the ones before it. */
  function change<T>(apply: Apply, send: (commit: (confirmed: Apply) => Promise<void>) => Promise<T>): Promise<T> {
    const layer = { apply };
    pending = [...pending, layer];
    emit();
    const drop = () => {
      if (!pending.includes(layer)) return;
      pending = pending.filter((other) => other !== layer);
      emit();
    };
    const commit = async (confirmed: Apply) => {
      // A fetch that started before this reply would bring the old value back.
      await queryClient.cancelQueries({ queryKey: key });
      if (closed) return;
      queryClient.setQueryData<Workspace>(key, (old) => old && confirmed(old));
      drop();
    };
    const result = tail.then(() => {
      if (closed) throw new Error('Signed out before this was saved.');
      return send(commit);
    }).finally(drop);
    tail = result.catch(() => {});
    return result;
  }

  const refresh = () => void queryClient.invalidateQueries({ queryKey: key });
  /** For Undo: nothing else is sent until the new versions are here, or can't be had. */
  const reload = async () => {
    await queryClient.fetchQuery({
      queryKey: key, queryFn: () => api.load(), staleTime: 0,
      // Without a connection it must fail, not wait for one and hold up every save.
      retry: false, networkMode: 'always',
    }).catch(() => {});
  };

  return {
    view,

    subscribe(listener) {
      listeners.add(listener);
      const unsubscribe = queryClient.getQueryCache().subscribe(listener);
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    },

    idle: () => tail.then(() => {}),
    close() {
      closed = true;
    },

    cake(cake) {
      const { record, release } = hold(cake.id);
      return change((workspace) => putCake(workspace, cake), async (commit) => {
        // Made while an earlier save was waiting: it follows that save's version.
        let { version } = cake;
        while (record.next.has(version)) version = record.next.get(version)!;
        const result = await api.cake({ ...cake, version });
        if (result.kind === 'saved') {
          record.next.set(version, result.version);
          await commit((workspace) => putCake(workspace, { ...cake, version: result.version }));
        } else {
          const { theirs } = result;
          await commit((workspace) => (theirs ? putCake(workspace, theirs) : dropCake(workspace, cake.id)));
        }
        refresh();
        return result;
      }).finally(release);
    },

    ingredient(item) {
      return change((workspace) => putIngredient(workspace, item), async (commit) => {
        await api.ingredient(item);
        await commit((workspace) => putIngredient(workspace, item));
        refresh();
      });
    },

    settings(settings) {
      const apply: Apply = (workspace) => ({ ...workspace, settings });
      return change(apply, async (commit) => {
        await api.settings(settings);
        await commit(apply);
        refresh();
      });
    },

    remove(kind, id) {
      const at = new Date().toISOString();
      const apply: Apply = (workspace) =>
        kind === 'cakes' ? dropCake(workspace, id) : markIngredient(workspace, id, at);
      const shown = kind === 'cakes' ? view()?.cakes ?? [] : [];
      const found = shown.findIndex((cake) => cake.id === id);
      // Hiding raises the version by one. Corrected below, once it's known what was stored.
      const stash = found === -1 ? undefined
        : { cake: { ...shown[found]!, version: shown[found]!.version + 1 }, index: found };
      if (stash) removed.set(id, stash);
      return change(apply, async (commit) => {
        try {
          await api.remove(kind, id);
        } catch (problem) {
          removed.delete(id);
          throw problem;
        }
        // On top of whatever was saved before it.
        const confirmed = queryClient.getQueryData<Workspace>(key)?.cakes.find((cake) => cake.id === id);
        if (stash && confirmed) stash.cake = { ...confirmed, version: confirmed.version + 1 };
        await commit(apply);
        refresh();
      });
    },

    restore(kind, id) {
      const stash = kind === 'cakes' ? removed.get(id) : undefined;
      /** The version an edit made straight after Undo starts from. */
      const predicted = stash && stash.cake.version + 1;
      const apply: Apply = (workspace) => {
        if (kind === 'ingredients') return markIngredient(workspace, id, null);
        // Showing it again raises the version once more.
        return stash ? putCake(workspace, { ...stash.cake, version: stash.cake.version + 1 }, stash.index) : workspace;
      };
      const { record, release } = hold(id);
      return change(apply, async (commit) => {
        await api.restore(kind, id);
        await commit(apply);
        removed.delete(id);
        await reload();
        const actual = queryClient.getQueryData<Workspace>(key)?.cakes.find((cake) => cake.id === id)?.version;
        if (predicted !== undefined && actual !== undefined && actual > predicted) record.next.set(predicted, actual);
      }).finally(release);
    },
  };
}
