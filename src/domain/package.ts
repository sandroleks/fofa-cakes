// What a package holds: read from the name she types, or the unit that is usual for it.
import { parseNumber } from './format';
import { plain } from './search';
import type { Unit } from './types';

export interface Package {
  amount: number;
  unit: Unit;
}

/** How shops write each unit, and how many of our unit it is. In plain letters. */
const WRITTEN: readonly (readonly [Unit, number, string])[] = [
  ['kg', 1, 'kg kgs kilo kilos quilo quilos кг'],
  ['g', 1, 'g gr grs gram grams grama gramas г гр'],
  ['ml', 1, 'ml мл'],
  ['ml', 10, 'cl'],
  ['L', 1, 'l lt litre litres liter liters litro litros л'],
  ['piece', 1, 'pc pcs piece pieces un uni unid unidade unidades egg eggs ovo ovos шт яиц яиця'],
];
const UNITS = new Map(WRITTEN.flatMap(([unit, times, words]) =>
  words.split(' ').map((word) => [plain(word), { unit, times }] as const)));

/** "1 kg", "250g", "0,75 l", and "4 x 125 g". The number doesn't belong to a word or another number. */
const SIZE = /(?<![\p{L}\p{N}.,])(?:(\d+)\s*[x×х]\s*)?(\d+(?:[.,]\d+)?)\s*(\p{L}+)/gu;
const HALF_DOZEN = /(?<!\p{L})(half a dozen|half dozen|meia duzia)(?!\p{L})/u;
const DOZEN = /(?<!\p{L})(dozen|duzia|десяток|дюжина)(?!\p{L})/u;

/** The package in a name: "Flour T55 1 kg" holds 1 kg. Null when it doesn't say. */
export function packageIn(name: string): Package | null {
  const text = plain(name);
  for (const [, times, number, word] of text.matchAll(SIZE)) {
    const found = UNITS.get(word!);
    if (!found) continue;
    // "1.000 g" is a thousand; "1.250 kg" is one and a quarter.
    const small = found.unit === 'g' || found.unit === 'ml';
    const size = parseNumber(small ? number!.replace(/^(\d{1,3})\.(\d{3})$/, '$1$2') : number);
    const amount = (size ?? 0) * found.times * Number(times ?? 1);
    if (amount > 0) return { amount, unit: found.unit };
  }
  if (HALF_DOZEN.test(text)) return { amount: 6, unit: 'piece' };
  const dozen = DOZEN.exec(text)?.[1];
  return dozen ? { amount: dozen === 'десяток' ? 10 : 12, unit: 'piece' } : null;
}

/** The unit she most likely means, until she chooses one: "1" is a kilo, and "250" are grams. */
export function usualUnit(kind: 'weight' | 'volume' | 'count', amount: number | null): Unit {
  if (kind === 'count') return 'piece';
  const large = amount !== null && amount <= 5;
  if (kind === 'volume') return large ? 'L' : 'ml';
  return large ? 'kg' : 'g';
}

/** For showing a name: "300 g" never breaks between the number and the unit. */
export const together = (name: string) => name.replace(/(\d) (?=\S)/g, '$1\u00a0');
