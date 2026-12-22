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

export function inPantry(items: readonly Ingredient[]): Ingredient[] {
  return items.filter((item) => item.deletedAt === null);
}

/** Offer "Add … to the pantry" unless that exact name is already there. */
export function canAddToPantry(items: readonly Ingredient[], query: string): boolean {
  const wanted = plain(query);
  return wanted !== '' && !inPantry(items).some((item) => plain(item.name) === wanted);
}
