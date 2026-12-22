import { createStore, type UseStore } from 'idb-keyval';

/** IndexedDB sometimes never answers, and that must not block the app. */
export function withLimit<T>(work: Promise<T>, otherwise: T, limit = 3000): Promise<T> {
  return new Promise((resolve) => {
    const done = (value: T) => {
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(done, limit, otherwise);
    work.then(done, () => done(otherwise));
  });
}

const FAILED = Symbol('failed');

/**
 * A database on this phone. The function it returns never throws and never hangs:
 * when the phone refuses, or doesn't answer, it gives `otherwise`.
 */
export function onPhone(database: string, table: string) {
  let store: UseStore | undefined;
  return async <T, F>(work: (store: UseStore) => Promise<T>, otherwise: F): Promise<T | F> => {
    const result = await withLimit<T | typeof FAILED>(
      (async () => work(store ??= createStore(database, table)))(), FAILED,
    );
    if (result !== FAILED) return result;
    // Opened afresh next time: one that hangs would hang for ever.
    store = undefined;
    return otherwise;
  };
}
