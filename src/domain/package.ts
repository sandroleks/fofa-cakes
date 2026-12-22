// What a package holds, read from the name she types.
//
// A wrong package makes every price of every cake wrong without a word, so only what is known
// to be right is read. Every word with a digit, and every number written as a word, has to be
// one of the forms below. If a single one is left over, nothing is read and she types it herself.
import { holdsThings, inShell } from './kinds';
import { plain } from './search';
import type { Unit } from './types';

export interface Package {
  amount: number;
  unit: Unit;
}

const oneOf = (words: string) => words.split(' ').map(plain).sort((a, b) => b.length - a.length).join('|');

/** How shops write each unit, and how many of our unit it is. In plain letters. */
const MEASURES: readonly (readonly [Unit, number, string])[] = [
  ['kg', 1, 'kg kgs kilo kilos quilo quilos кг кило кіло'],
  ['g', 1, 'g gr grs gram grams grama gramas г гр'],
  ['ml', 1, 'ml мл'],
  ['ml', 10, 'cl'],
  ['L', 1, 'l lt litre litres liter liters litro litros л литр литра літр літра'],
];
const PIECES = 'pc pcs piece pieces un uni unid unidade unidades шт';
const DOZENS: readonly (readonly [number, string])[] = [
  [12, 'dozen dozens duzia duzias дюжина дюжини дюжины'], [10, 'десяток десятки'],
];
const EGGS = 'ovo ovos egg eggs яиц яйця яєць';

const measure = oneOf(MEASURES.map(([, , words]) => words).join(' '));
const large = oneOf([MEASURES[0]![2], MEASURES[4]![2]].join(' '));
const piece = oneOf(PIECES);
const dozen = oneOf(DOZENS.map(([, words]) => words).join(' '));
/** "500", "1,5", "1/2", "1 1/2" and "½". */
const number = '(?:\\d )?[13]\\/[234]|\\d{0,2}[½¼¾]|\\d{1,5}(?:[.,]\\d{1,3})?';
const count = '\\d{1,3}';
/** What several of something come in. It only explains a count beside it: "16g x 10 saq". */
const each = `(?: ?(?:${piece}|${oneOf('saq saqs saqueta saquetas sachet sachets')}))?`;
const half = oneOf('meio meia half пів');
const one = oneOf('um uma one один одна');
const andHalf = '(?: e mei[oa]| and a half)';

type Read = (parts: (string | undefined)[]) => Package | null;
const NOTHING: Read = () => null;

/** What a word with a number can be, from its first letter to the end of a word. The first that fits counts. */
const FORMS: readonly (readonly [RegExp, Read | null])[] = ([
  // Known not to be amounts: "33%", "35%mg", "25 cm", "20x20 cm", "T55", "W2", "tipo 65", "00".
  ['\\d{1,3}(?:[.,]\\d+)? ?%\\p{L}*', NOTHING],
  ['\\d+(?:[.,]\\d+)?(?: ?x ?\\d+(?:[.,]\\d+)?){0,2} ?(?:cm|mm|см|мм)', NOTHING],
  ['[tт]\\d{2,3}|w\\d{1,3}|0{2,3}', NOTHING],
  // "C1" is a size of eggs. Of anything else it may be a box of one.
  ['[cс][0-2]', null],
  ['(?:tipo|type|тип) \\d{1,4}', NOTHING],
  // "meio gordo" and "meio amargo" say what it is like.
  ['mei[oa] (?:gord[oa]|sal|amargo|magr[oa])|half fat', NOTHING],
  // One size with one count: "6 x 1 L", "6 un x 1 L" and "1 L x 6".
  [`(${count})(?: ?(?:${piece}))? ?x ?(${number}) ?(${measure})`, ([times, size, unit]) => several(times!, size!, unit!)],
  [`(${number}) ?(${measure}) ?x ?(${count})${each}(?! (?:${measure}|${piece}|cm|mm|m|см|мм|м|x|%))`, ([size, unit, times]) => several(times!, size!, unit!)],
  // One size.
  [`(${number}) ?(${large})${andHalf}`, ([size, unit]) => sizeOf(size!, unit!, 0.5)],
  [`(?:${one}) (${large})(${andHalf})?`, ([unit, more]) => sizeOf('1', unit!, more ? 0.5 : 0)],
  [`(?:${large})${andHalf}`, NOTHING],
  [`(?:${half}) (${large})`, ([unit]) => sizeOf('1/2', unit!)],
  [`(${number}) ?(${measure})`, ([size, unit]) => sizeOf(size!, unit!)],
  [`(\\d{1,4}) ?(?:${piece})`, ([size]) => ({ amount: Number(size), unit: 'piece' })],
  // Dozens.
  [`(${number}|${half}|half a|a)? ?(${dozen})(${andHalf})?`, ([size, word, more]) => dozens(size, word!, Boolean(more))],
] satisfies [string, Read | null][]).map(([form, read]) => [new RegExp(`(?:${form})(?= |$)`, 'uy'), read] as const);

/** Numbers as words. Beside a form they have to be explained like digits. */
const NUMBER_WORDS = new Set([
  'one two three four five six seven eight nine ten eleven twelve half quarter',
  'um uma dois duas três quatro cinco seis sete oito nove dez onze doze meio meia',
  'один одна одне два дві три чотири пʼять пять шість сім вісім девять десять одинадцять дванадцять пів половина півтора півтори',
  'одно две четыре шесть семь восемь девять десять одиннадцать двенадцать пол полтора полторы',
  'twenty thirty forty fifty hundred vinte trinta quarenta cinquenta cem двадцять тридцять сорок пятдесят сто двадцать тридцать пятьдесят',
].flatMap((words) => words.split(' ').map(plain)));
/** They say that there are several, but not how many. */
const SEVERAL = new Set('pack packs multipack twin twinpack bipack tripack duo trio par pares pair pairs saqueta saquetas sachets x'.split(' ').map(plain));
const UNIT_ALONE = new RegExp(`^(?:${dozen})$`, 'u');
const holdsNumber = (word: string) => /[\d½¼¾]/.test(word) || NUMBER_WORDS.has(word) || UNIT_ALONE.test(word);

/** One space between words. Signs that say nothing are gone; those beside a digit stay, and have to be explained. */
function tidy(name: string): string {
  return plain(name)
    .replace(/['’ʼ`]/g, '')
    .replace(/[×*]/g, 'x')
    // The Cyrillic letter that looks the same.
    .replace(/(?<!\p{L})х(?= ?\d)/gu, 'x')
    .replace(/[()[\]{}"“”«»„·•|;:!?]/g, ' ')
    .replace(/,(?!\d)|(?<!\d),/g, ' ')
    .replace(/(?<=[\p{L}\p{N}%])\.(?=\s|$)/gu, ' ')
    // "meio-gordo", "s/sal" and "M/G" are words.
    .replace(/(?<=\p{L}|\s|^)[-–—/&](?=\p{L}|\s|$)/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The package in a name: "Flour T55 1 kg" holds 1 kg. Null when it doesn't say, or isn't certain. */
export function packageIn(name: string): Package | null {
  const text = tidy(name);
  const eggs = justEggs(text);
  if (eggs) return eggs;
  const found: Package[] = [];
  let at = 0;
  while (at < text.length) {
    let end = 0;
    for (const [form, read] of FORMS) {
      form.lastIndex = at;
      const match = form.exec(text);
      if (!match || (read === null && !inShell(name))) continue;
      end = form.lastIndex;
      const size = read?.(match.slice(1));
      if (size) found.push(size);
      // A size that can't be right: "0 kg", or "1,000 g".
      else if (read && read !== NOTHING) return null;
      break;
    }
    if (end === 0) {
      const next = text.indexOf(' ', at);
      end = next === -1 ? text.length : next;
      const word = text.slice(at, end);
      if (holdsNumber(word) || SEVERAL.has(word)) return null;
    }
    at = end + 1;
  }
  const [only] = found;
  if (!only || found.length > 1) return null;
  // "Ovos 12 L" are large eggs, and "Copos 200ml" are cups. Of these she buys a number.
  if (only.unit !== 'piece' && (holdsThings(name) || inShell(name))) return null;
  return only;
}

/** "12 ovos", when nothing else is said: in "Massa 4 ovos" the eggs are in the pasta. */
function justEggs(text: string): Package | null {
  const match = new RegExp(`^(\\d{1,3}) (?:${oneOf(EGGS)})(?: (?:s|m|l|xl))?$`, 'u').exec(text);
  return match && Number(match[1]) > 0 ? { amount: Number(match[1]), unit: 'piece' } : null;
}

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

/** Null for what can be read in two ways: "1,000 g" is one gram here and a thousand in England. */
function valueOf(text: string, small: boolean): number | null {
  const fraction = /^(?:(\d) )?(\d)\/(\d)$/.exec(text);
  if (fraction) return Number(fraction[2]) < Number(fraction[3]) ? Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]) : null;
  const extra = FRACTIONS[text.at(-1)!];
  if (extra) return Number(text.slice(0, -1)) + extra;
  if (small && /^[1-9]\d{0,2}\.\d{3}$/.test(text)) return Number(text.replace('.', ''));
  if (small && /[.,]\d{3}$/.test(text)) return null;
  return Number(text.replace(',', '.'));
}

const rounded = (value: number) => Math.round(value * 1e6) / 1e6;

function sizeOf(size: string, word: string, more = 0, times = 1): Package | null {
  const [unit, factor] = MEASURES.find(([, , words]) => words.split(' ').some((one) => plain(one) === word))!;
  const value = valueOf(size, unit === 'g' || unit === 'ml');
  const amount = value === null ? 0 : rounded((value + more) * factor * times);
  return amount > 0 ? { amount, unit } : null;
}

function several(times: string, size: string, unit: string): Package | null {
  return sizeOf(size, unit, 0, Number(times));
}

function dozens(size: string | undefined, word: string, more: boolean): Package | null {
  const each = DOZENS.find(([, words]) => words.split(' ').some((one) => plain(one) === word))![0];
  const isHalf = size !== undefined && !/\d|^a$/.test(size) && !(size in FRACTIONS);
  const value = size === undefined || size === 'a' ? 1 : isHalf ? 0.5 : valueOf(size, false);
  const amount = value === null ? 0 : rounded((value + (more ? 0.5 : 0)) * each);
  // Nobody sells part of an egg.
  return amount > 0 && Number.isInteger(amount) ? { amount, unit: 'piece' } : null;
}

/** Whether `next` is `name` with less in it: "Farinha T55 1 kg" and "Farinha". Then its package still holds. */
export function sameThing(name: string, next: string): boolean {
  const before = new Set(tidy(name).split(' '));
  const words = tidy(next).split(' ').filter(Boolean);
  const said = (word: string) => /\d/.test(word) && !/^(?:[tт]\d{2,3}|w\d{1,3}|[cс][0-3]|0{2,3})$/u.test(word);
  return words.length > 0 && words.every((word) => before.has(word) && !said(word));
}

/** For showing a name: "300 g" never breaks between the number and the unit. */
export const together = (name: string) => name.replace(/(\d) (?=\S)/g, '$1\u00a0');
