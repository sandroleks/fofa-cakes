// What this phone remembers of a restore until it is finished, and who goes on with it: the panel
// she started it in, or, once that is gone, RestoreAgain above the screens.
import { del, get, set } from 'idb-keyval';
import { onPhone } from '../../data/limit';
import { isObject } from '../../data/shape';
import type { Begun, Memory } from '../../import/restore';

const phone = onPhone('fofa-restoring', 'begun');

const isBegun = (value: unknown): value is Begun =>
  isObject(value) && isObject(value.copy) && isObject(value.copy.data) && isObject(value.sent) && isObject(value.sent.data);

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

/** Panels that are open or at work: meanwhile nobody else goes on with it. */
let held = 0;
export const isHeld = () => held > 0;
export function hold(): () => void {
  held += 1;
  return () => { held -= 1; };
}

/** Counts how often a panel was left without knowing how it ended. */
let left = 0;
const listeners = new Set<() => void>();

export function leaveUnfinished() {
  left += 1;
  listeners.forEach((listener) => listener());
}

export const timesLeft = () => left;
export function onLeft(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
