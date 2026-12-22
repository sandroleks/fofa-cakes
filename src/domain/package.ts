// What a package holds: read from the name she types, or the unit that is usual for it.
//
// A wrong package makes every price of every cake wrong without a word. So a name is only read
// when it can mean one thing. With two sizes in it, or a number left over, she types it herself.
import { parseNumber } from './format';
import { plain } from './search';
import type { Unit } from './types';

export interface Package {
  amount: number;
  unit: Unit;
}

/** How shops write each unit, and how many of our unit it is. In plain letters. */
const WRITTEN: readonly (readonly [Unit, number, string])[] = [
  ['kg', 1, 'kg kgs kilo kilos quilo quilos кг кило кіло'],
  ['g', 1, 'g gr grs gram grams grama gramas г гр'],
  ['ml', 1, 'ml мл'],
  ['ml', 10, 'cl'],
  ['L', 1, 'l lt litre litres liter liters litro litros л литр литра літр літра'],
  ['piece', 1, 'pc pcs piece pieces un uni unid unidade unidades egg eggs ovo ovos шт яиц яиця'],
  ['piece', 12, 'dozen dozens duzia duzias дюжина дюжини дюжины'],
  ['piece', 10, 'десяток десятки десятка десятків десятков'],
];
const UNITS = new Map(WRITTEN.flatMap(([unit, times, words]) =>
  words.split(' ').map((word) => [plain(word), { unit, times }] as const)));
/** Said without a number, these are one. */
const ALONE = new Set(['dozen', 'duzia', 'дюжина', 'десяток']);
const HALF = new Set(['meio', 'meia', 'half', 'пів', 'пол'].map(plain));
const ONE = new Set(['um', 'uma', 'one', 'один', 'одна']);
/** "Farinha tipo 65": the kind of flour, not an amount. */
const KIND = new Set(['tipo', 'type', 'тип']);
const TIMES = new Set(['x', 'х', '×', '*']);
const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

type Token = { number: string } | { word: string } | { sign: string };
type Part = { size: Package } | { count: number } | 'times';

const TOKENS = /(?<number>(?:\d\s+)?\d+\/\d+|\d+(?:[.,]\d+)?[½¼¾]?|[½¼¾])|(?<word>\p{L}+)|(?<sign>[^\s\p{L}\d])/gu;
/** "1Lx6" is "1L x 6". */
const GLUED = new RegExp(`(\\d\\s*(?:${[...UNITS.keys()].join('|')}))[xх](?=\\s*\\d)`, 'gu');

/** "1/2", "1 1/2", "1½", "0,5" */
function valueOf(text: string): number {
  const fraction = /^(?:(\d)\s+)?(\d+)\/(\d+)$/.exec(text);
  if (fraction) return Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
  const extra = FRACTIONS[text.at(-1)!];
  return (parseNumber(extra ? text.slice(0, -1) : text) ?? 0) + (extra ?? 0);
}

/** The sizes and the numbers in a name, in order. What only names the thing is left out. */
function partsOf(name: string): Part[] {
  const text = plain(name).replace(GLUED, '$1 x ');
  const tokens = [...text.matchAll(TOKENS)].map((match) => ({
    ...match.groups as Token, start: match.index, end: match.index + match[0].length,
  }));
  const wordAt = (at: number) => { const token = tokens[at]; return token && 'word' in token && token.word || undefined; };
  const signAt = (at: number) => { const token = tokens[at]; return token && 'sign' in token && token.sign || undefined; };
  const touch = (at: number) => tokens[at] !== undefined && tokens[at + 1] !== undefined && tokens[at]!.end === tokens[at + 1]!.start;

  const parts: Part[] = [];
  /** `at`: where its unit is. Returns how far it reads: "um quilo e meio" goes on. */
  const size = (value: number, at: number): number => {
    const { unit, times } = UNITS.get(wordAt(at)!)!;
    const half = (wordAt(at + 1) === 'e' && HALF.has(wordAt(at + 2) ?? '')) ? 2
      : (wordAt(at + 1) === 'and' && wordAt(at + 2) === 'a' && HALF.has(wordAt(at + 3) ?? '')) ? 3 : 0;
    parts.push({ size: { unit, amount: (value + (half ? 0.5 : 0)) * times } });
    return at + half;
  };

  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]!;
    const next = wordAt(at + 1);
    if ('number' in token && token.number) {
      const before = wordAt(at - 1);
      const isTimes = before !== undefined && TIMES.has(before);
      // "T55" and "7up" are names; "33%" is about the thing itself.
      if (before && !isTimes && touch(at - 1)) continue;
      if (signAt(at + 1) === '%') continue;
      if (next && UNITS.has(next)) {
        const small = ['g', 'ml'].includes(UNITS.get(next)!.unit);
        // "1.000 g" is a thousand; "1.250 kg" is one and a quarter.
        at = size(valueOf(small ? token.number.replace(/^(\d{1,3})\.(\d{3})$/, '$1$2') : token.number), at + 1);
      } else if (next && !TIMES.has(next) && touch(at)) continue;
      // "Type 00 flour"
      else if (/^0\d*$/.test(token.number) || (before && KIND.has(before))) continue;
      else parts.push({ count: valueOf(token.number) });
      continue;
    }
    const word = 'word' in token && token.word ? token.word : 'sign' in token ? token.sign : '';
    const one = ONE.has(word);
    const unitAt = next === 'a' ? at + 2 : at + 1;
    if (TIMES.has(word)) parts.push('times');
    else if ((HALF.has(word) || one) && UNITS.has(wordAt(unitAt) ?? '')) at = size(one ? 1 : 0.5, unitAt);
    else if (ALONE.has(word) || (UNITS.has(word) && next === 'e' && HALF.has(wordAt(at + 2) ?? ''))) at = size(1, at);
  }
  return parts;
}

/** The package in a name: "Flour T55 1 kg" holds 1 kg. Null when it doesn't say, or isn't clear. */
export function packageIn(name: string): Package | null {
  const parts = partsOf(name);
  const sizes = parts.flatMap((part) => (part !== 'times' && 'size' in part ? part.size : []));
  const counts = parts.flatMap((part) => (part !== 'times' && 'count' in part ? part.count : []));
  let found: Package | undefined;
  if (parts.length === 1) [found] = sizes;
  else if (parts.length === 3 && parts[1] === 'times') {
    // "4 x 125 g", "1 L x 6" and "6 un x 1 L"
    const pieces = sizes.length === 2 ? sizes.find(({ unit }) => unit === 'piece') : undefined;
    const each = sizes.find((size) => size !== pieces);
    const times = pieces?.amount ?? counts[0];
    if (each && times !== undefined) found = { amount: each.amount * times, unit: each.unit };
  }
  if (!found || !(found.amount > 0) || !Number.isFinite(found.amount)) return null;
  // "Ovos 12 L" are large eggs.
  if (found.unit === 'L' && found.amount >= 4 && /(?<!\p{L})(ovos?|eggs?|яиця|яиц)(?!\p{L})/u.test(plain(name))) return null;
  return { amount: Math.round(found.amount * 1e6) / 1e6, unit: found.unit };
}

/** Whether a name says anything about how much there is, clear or not. */
export const saysHowMuch = (name: string): boolean => partsOf(name).some((part) => part !== 'times');

/** The unit an amount can only mean, until she chooses one. Null when it isn't sure. */
export function usualUnit(kind: 'weight' | 'volume' | 'count', amount: number | null): Unit | null {
  if (kind === 'count') return 'piece';
  if (amount === null || (amount > 1.5 && amount < 30)) return null;
  if (kind === 'volume') return amount <= 1.5 ? 'L' : 'ml';
  return amount <= 1.5 ? 'kg' : 'g';
}

/** For showing a name: "300 g" never breaks between the number and the unit. */
export const together = (name: string) => name.replace(/(\d) (?=\S)/g, '$1\u00a0');
