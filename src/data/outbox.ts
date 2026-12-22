// The changes on their way, kept in IndexedDB until the database has answered,
// and the version each finished cake change got. Apart for every account.
// Nothing here throws, and nothing waits for ever for a storage that hangs.
import { createStore, del, delMany, entries, keys, set, type UseStore } from 'idb-keyval';
import type { Ingredient, Settings, ShownCake } from '../domain/types';
import type { Kind } from './changes';
import { withLimit } from './limit';
import { isCake, isIngredient, isObject, isSettings } from './shape';

export type Change =
  /** `revive`: she keeps her version of a cake that was deleted elsewhere. */
  | { type: 'cake'; cake: ShownCake; revive?: boolean }
  | { type: 'ingredient'; item: Ingredient }
  | { type: 'settings'; settings: Settings }
  | { type: 'remove'; kind: Kind; id: string }
  /** `cake` and `index` let Undo show the cake at once. */
  | { type: 'restore'; kind: Kind; id: string; cake?: ShownCake; index?: number };

export interface Entry {
  id: string;
  /** Changes are sent in this order. */
  order: number;
  at: string;
  /** What to call it in a message. */
  name: string;
  /** True once a request may have reached the database. */
  sent: boolean;
  change: Change;
}

/** What a saved cake change became, so that copies marked with it can be settled. */
export interface Finished {
  cakeId: string;
  version: number;
  at: number;
}

export interface Outbox {
  /** `broken` are entries that can't be read. They stay until `remove(id)`. */
  load(): Promise<{ entries: Entry[]; finished: Map<string, Finished>; broken: { id: string; value: unknown }[] }>;
  /** False when this phone can't keep it. */
  put(entry: Entry): Promise<boolean>;
  remove(id: string): Promise<void>;
  finish(changeId: string, result: Finished): Promise<void>;
  /** Forgets every waiting change. */
  clear(): Promise<void>;
}

const KEPT_FOR = 60 * 24 * 60 * 60 * 1000;

function isChange(value: unknown): value is Change {
  if (!isObject(value)) return false;
  switch (value.type) {
    case 'cake': return isCake(value.cake);
    case 'ingredient': return isIngredient(value.item);
    case 'settings': return isSettings(value.settings);
    case 'remove':
    case 'restore':
      return (value.kind === 'cakes' || value.kind === 'ingredients') && typeof value.id === 'string'
        && (value.cake === undefined || isCake(value.cake));
    default: return false;
  }
}

function isEntry(value: unknown): value is Entry {
  return isObject(value) && typeof value.id === 'string' && typeof value.order === 'number'
    && typeof value.at === 'string' && typeof value.name === 'string' && typeof value.sent === 'boolean'
    && isChange(value.change);
}

/** Opened on first use, so a phone that refuses storage only fails when it is touched. */
let opened: UseStore | undefined;
const store = (): UseStore => (opened ??= createStore('fofa-outbox', 'changes'));

export function deviceOutbox(accountId: string): Outbox {
  const change = (id: string) => `${accountId}/change/${id}`;
  const done = (id: string) => `${accountId}/done/${id}`;
  const quietly = (work: () => Promise<unknown>) => withLimit(work().then(() => {}), undefined);

  return {
    load: () => withLimit((async () => {
      const found: Entry[] = [];
      const broken: { id: string; value: unknown }[] = [];
      const finished = new Map<string, Finished>();
      const old: string[] = [];
      for (const [key, value] of await entries<string, unknown>(store())) {
        if (key.startsWith(change(''))) {
          if (isEntry(value)) found.push(value);
          else broken.push({ id: key.slice(change('').length), value });
        } else if (key.startsWith(done(''))) {
          const result = value as Partial<Finished>;
          if (typeof result.cakeId === 'string' && typeof result.version === 'number'
            && typeof result.at === 'number' && Date.now() - result.at < KEPT_FOR) {
            finished.set(key.slice(done('').length), result as Finished);
          } else old.push(key);
        }
      }
      if (old.length > 0) await delMany(old, store());
      return { entries: found.sort((a, b) => a.order - b.order), finished, broken };
    })(), { entries: [], finished: new Map<string, Finished>(), broken: [] }),

    put: (entry) => withLimit((async () => {
      await set(change(entry.id), entry, store());
      return true;
    })(), false),

    remove: (id) => quietly(async () => del(change(id), store())),
    finish: (id, result) => quietly(async () => set(done(id), result, store())),

    clear: () => quietly(async () => {
      const mine = (await keys<string>(store())).filter((key) => key.startsWith(change('')));
      await delMany(mine, store());
    }),
  };
}
