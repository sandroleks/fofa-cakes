// A place in localStorage for what must be safe in the same moment. The page can
// go away at any time, and a write to IndexedDB that has only just begun is then
// lost. Nothing here throws.

export interface Shelf {
  /** False when this phone refuses. */
  put(id: string, value: unknown): boolean;
  /** `value` is undefined when it is damaged. Whoever reads it checks its shape. */
  all(): { id: string; value: unknown }[];
  get(id: string): unknown;
  drop(id: string): void;
  clear(): void;
}

// JSON turns NaN into null, and a field without a number would come back as an empty one.
const NAN = '\u0000NaN';
const pack = (value: unknown) => JSON.stringify(value, (_key, part: unknown) => (Number.isNaN(part) ? NAN : part));
const unpack = (text: string): unknown => JSON.parse(text, (_key, part: unknown) => (part === NAN ? Number.NaN : part));

export function shelf(prefix: string): Shelf {
  const attempt = <T>(work: () => T, otherwise: T): T => {
    try {
      return work();
    } catch {
      return otherwise;
    }
  };
  const ids = () => attempt(() => Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)), []);
  const get = (id: string) => attempt<unknown>(() => unpack(localStorage.getItem(prefix + id)!) ?? undefined, undefined);
  const drop = (id: string) => attempt(() => localStorage.removeItem(prefix + id), undefined);

  return {
    put: (id, value) => attempt(() => {
      localStorage.setItem(prefix + id, pack(value));
      return true;
    }, false),
    all: () => ids().map((id) => ({ id, value: get(id) })),
    get,
    drop,
    clear: () => ids().forEach(drop),
  };
}
