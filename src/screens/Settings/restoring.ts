// What this phone remembers of a restore until it is finished, and who goes on with it: the panel
// she started it in, or, once that is closed, RestoreAgain above the screens.
import { del, get, set } from 'idb-keyval';
import { onPhone } from '../../data/limit';
import { isObject } from '../../data/shape';
import type { Begun, Memory } from '../../import/restore';

const phone = onPhone('fofa-restoring', 'begun');

const isBegun = (value: unknown): value is Begun =>
  isObject(value) && isObject(value.copy) && isObject(value.copy.data) && isObject(value.sent) && isObject(value.sent.data)
  && isObject(value.before);

export const memoryOf = (accountId: string): Memory => ({
  async get() {
    const begun = await phone((db) => get<unknown>(accountId, db), null);
    return isBegun(begun) ? begun : null;
  },
  put: (begun) => phone((db) => set(accountId, begun, db), undefined),
  clear: () => phone((db) => del(accountId, db), undefined),
});

/** For signing out. */
export const forgetRestore = (accountId: string): Promise<void> => memoryOf(accountId).clear();

/**
 * One restore at a time, also with Fofa open in two tabs: the second one waits, and then finds an
 * account that isn't empty any more.
 */
export function inTurn<T>(accountId: string, work: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return work();
  return navigator.locks.request(`fofa-restoring/${accountId}`, work) as Promise<T>;
}

/** Panels about a restore that are open or at work: meanwhile nobody else speaks of one. */
let held = 0;
const listeners = new Set<() => void>();
export const isHeld = () => held > 0;
export function onHeld(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function hold(): () => void {
  const add = (more: number) => {
    held += more;
    listeners.forEach((listener) => listener());
  };
  add(1);
  return () => add(-1);
}
