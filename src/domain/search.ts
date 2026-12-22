import type { Ingredient } from './types';

/** Lower case without accents, so "acucar" finds "Açúcar". */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

const wordsOf = (query: string) => plain(query).split(/\s+/).filter(Boolean);

/** 0 = name starts with it, 1 = a word starts with it, 2 = found inside, null = no match. */
function rank(name: string, word: string): number | null {
  const text = plain(name);
  if (text.startsWith(word)) return 0;
  if (text.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(word))) return 1;
  return text.includes(word) ? 2 : null;
}

/** Each word she types is looked for on its own. Best matches first. An empty query finds everything. */
export function searchByName<T extends { name: string }>(items: readonly T[], query: string): T[] {
  const words = wordsOf(query);
  return items
    .map((item) => {
      const ranks = words.map((word) => rank(item.name, word));
      return { item, rank: ranks.includes(null) ? null : ranks.reduce<number>((sum, next) => sum + next!, 0) };
    })
    .filter((entry): entry is { item: T; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name, 'pt'))
    .map((entry) => entry.item);
}

/** The parts of `name` that match, as [start, end] in order, to show them in bold. */
export function findIn(name: string, query: string): [number, number][] {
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
  const starts = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((word) => word.index);
  return wordsOf(query)
    .map((word): [number, number] | null => {
      const start = starts.find((index) => text.startsWith(word, index)) ?? text.indexOf(word);
      return start === -1 ? null : [from[start]!, from[start + word.length] ?? name.length];
    })
    .filter((part) => part !== null)
    .sort((a, b) => a[0] - b[0])
    .reduce<[number, number][]>((parts, [start, end]) => {
      const last = parts.at(-1);
      if (last && start <= last[1]) last[1] = Math.max(last[1], end);
      else parts.push([start, end]);
      return parts;
    }, []);
}

export function inPantry(items: readonly Ingredient[]): Ingredient[] {
  return items.filter((item) => item.deletedAt === null);
}

/** Offer "Add … to the pantry" unless that exact name is already there. */
export function canAddToPantry(items: readonly Ingredient[], query: string): boolean {
  const wanted = plain(query);
  return wanted !== '' && !inPantry(items).some((item) => plain(item.name) === wanted);
}
