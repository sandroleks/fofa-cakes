/** localStorage for tests outside a browser. As there, each item is also a property of its own. */
export class FakeStorage {
  [key: string]: unknown;
  setItem(key: string, value: string) { this[key] = String(value); }
  getItem(key: string): string | null { return Object.hasOwn(this, key) ? this[key] as string : null; }
  removeItem(key: string) { delete this[key]; }
}
