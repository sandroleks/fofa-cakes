import type { Ingredient } from './types';

/** Lower case without accents, so "acucar" finds "Açúcar". */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** 0 = name starts with it, 1 = a word starts with it, 2 = found inside, null = no match. */
function rank(name: string, query: string): number | null {
  const text = plain(name);
  if (text.startsWith(query)) return 0;
  if (text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(query))) return 1;
  return text.includes(query) ? 2 : null;
}

/** Best matches first. An empty query finds everything. */
export function searchByName<T extends { name: string }>(items: readonly T[], query: string): T[] {
  const wanted = plain(query);
  return items
    .map((item) => ({ item, rank: rank(item.name, wanted) }))
    .filter((entry): entry is { item: T; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name, 'pt'))
    .map((entry) => entry.item);
}

/** Where `query` is in `name`, as [start, end], to show that part in bold. Null when it isn't. */
export function findIn(name: string, query: string): [number, number] | null {
  const wanted = plain(query);
  if (wanted === '') return null;
  // `plain` can change the length of a name, so each of its letters remembers where it came from.
  let text = '';
  const from: number[] = [];
  let at = 0;
  for (const letter of name) {
    const simple = letter.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    for (let i = 0; i < simple.length; i += 1) from.push(at);
    text += simple;
    at += letter.length;
  }
  const words = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((word) => word.index);
  const start = words.find((word) => text.startsWith(wanted, word)) ?? text.indexOf(wanted);
  if (start === -1) return null;
  return [from[start]!, from[start + wanted.length] ?? name.length];
}

export function inPantry(items: readonly Ingredient[]): Ingredient[] {
  return items.filter((item) => item.deletedAt === null);
}

/** Offer "Add … to the pantry" unless that exact name is already there. */
export function canAddToPantry(items: readonly Ingredient[], query: string): boolean {
  const wanted = plain(query);
  return wanted !== '' && !inPantry(items).some((item) => plain(item.name) === wanted);
}
