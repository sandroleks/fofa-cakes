// The prices she is typing in this tab, and those that were left unfinished. Nothing
// here is ever sent: "7" may be the beginning of "75". Only `save.price` says she is done.
import type { ShownCake } from '../domain/types';
import type { Report } from './reports';
import { dropDamaged, dropTyped, keepTyped, readTyped, typedNow, type Typed } from './typed';

const DAMAGED = 'typed/';

export type Typing = ReturnType<typeof createTyping>;

export function createTyping(accountId: string) {
  /** By cake. `field` is where she types it; without one she has left it unfinished. */
  const known = new Map<string, { typed: Typed; field?: object }>();
  /** Cakes she has dealt with in this tab. What was stored about them before no longer counts. */
  const touched = new Set<string>();
  let left: readonly Typed[] = [];
  let reports: readonly Report[] = [];
  const listeners = new Set<() => void>();

  function emit() {
    const open = [...known.values()].filter(({ field }) => !field).map(({ typed }) => typed)
      .sort((a, b) => b.at.localeCompare(a.at));
    if (open.length !== left.length || open.some((one, index) => one !== left[index])) left = open;
    listeners.forEach((listener) => listener());
  }

  /** She is done with it, or goes back to the price it had. Only what this tab knows of is dropped. */
  function done(cakeId: string): void {
    touched.add(cakeId);
    const mine = known.get(cakeId);
    if (!mine) return;
    known.delete(cakeId);
    dropTyped(accountId, mine.typed);
    emit();
  }

  return {
    left: () => left,
    /** What can't be read any more, for the shell. */
    reports: () => reports,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** What was left on this phone before. */
    async start(): Promise<void> {
      const { typed, damaged } = await readTyped(accountId);
      for (const one of typed) {
        // She is typing there, or it is offered already.
        if (known.has(one.cake.id)) continue;
        if (touched.has(one.cake.id)) dropTyped(accountId, one);
        else known.set(one.cake.id, { typed: one });
      }
      reports = damaged.map(({ id, name }) => ({
        id: DAMAGED + id, what: 'unreadable', about: id, keepOpen: false,
        text: name ? `Couldn’t read the price you were typing for ${name}.` : 'Couldn’t read a price you were typing.',
      }));
      emit();
    },
    keep(field: object, from: ShownCake, price: number | null): boolean {
      const typed = typedNow(from, price);
      if (!typed) {
        done(from.id);
        return true;
      }
      touched.add(from.id);
      known.set(from.id, { typed, field });
      emit();
      return keepTyped(accountId, typed);
    },
    done,
    /** The field goes away. What she didn't finish there is offered again. */
    leave(field: object): void {
      for (const one of known.values()) if (one.field === field) one.field = undefined;
      emit();
    },
    /** She closed a message. False when it isn't one of these. */
    dismiss(id: string): boolean {
      if (!id.startsWith(DAMAGED)) return false;
      dropDamaged(accountId, id.slice(DAMAGED.length));
      reports = reports.filter((report) => report.id !== id);
      emit();
      return true;
    },
  };
}
