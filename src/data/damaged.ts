// Unfinished work of hers that can't be read any more, in neither of its two places
// (see twice.ts). The shell says so at the start, until she closes the message.
import { dropDamagedDraft, readDrafts } from './drafts';
import type { Report } from './reports';
import { dropDamaged, readTyped } from './typed';

const PRICE = 'typed/';
const RECIPE = 'draft/';

export type DamagedWork = ReturnType<typeof createDamaged>;

export function createDamaged(accountId: string) {
  let reports: readonly Report[] = [];
  const listeners = new Set<() => void>();
  const set = (next: readonly Report[]) => {
    reports = next;
    listeners.forEach((listener) => listener());
  };
  const report = (id: string, about: string, text: string): Report => ({ id, what: 'unreadable', about, text, keepOpen: false });

  return {
    reports: () => reports,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async start(): Promise<void> {
      const [typed, drafts] = await Promise.all([readTyped(accountId), readDrafts(accountId)]);
      set([
        ...drafts.damaged.map(({ id, name }) => report(RECIPE + id, id.split('/')[0]!,
          name ? `Couldn’t read your unfinished changes to ${name}.` : 'Couldn’t read a recipe you were entering.')),
        ...typed.damaged.map(({ id, name }) => report(PRICE + id, id,
          name ? `Couldn’t read the price you were typing for ${name}.` : 'Couldn’t read a price you were typing.')),
      ]);
    },
    /** She closed a message. False when it isn't one of these. */
    dismiss(id: string): boolean {
      if (id.startsWith(PRICE)) dropDamaged(accountId, id.slice(PRICE.length));
      else if (id.startsWith(RECIPE)) dropDamagedDraft(accountId, id.slice(RECIPE.length));
      else return false;
      set(reports.filter((one) => one.id !== id));
      return true;
    },
  };
}
