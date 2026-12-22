// The package at the end of a name: "Flour T55 1 kg" holds 1 kg.
//
// A wrong package makes every price of every cake wrong, so a name is read only when it ends with
// one size and has nothing else in it that could be about an amount. Otherwise she types it.
import { plain } from './search';
import type { Unit } from './types';

export interface Package {
  amount: number;
  unit: Unit;
}

const list = (words: string) => words.trim().split(/\s+/).map(plain);
const oneOf = (words: string) => list(words).sort((a, b) => b.length - a.length).join('|');

/** How shops write each unit, and how many of ours it is. */
const UNITS: readonly (readonly [Unit, number, string])[] = [
  ['kg', 1, 'kg kgs kilo kilos quilo quilos кг кіло кило'],
  ['L', 1, 'l lt litre litres liter liters litro litros л літр літра литр литра'],
  ['g', 1, 'g gr grs gram grams grama gramas г гр'],
  ['ml', 1, 'ml мл'],
  ['ml', 10, 'cl'],
  ['piece', 1, 'pc pcs piece pieces un uni unid unidade unidades шт'],
  ['piece', 12, 'dozen dozens duzia duzias дюжина дюжини дюжины'],
  ['piece', 10, 'десяток десятки'],
];
const PIECE = oneOf(UNITS[5]![2]);
/** "6 x 1 L", "250 g x 2", "1/2 kg", "1½ kg", "meio quilo", "um quilo e meio", "meia dúzia", "2 dúzias", "10 un". */
const SIZE = new RegExp(
  `(?<=^| )(?:(?<before>\\d{1,3})(?: ?(?:${PIECE}))? ?[xх] ?)?`
  + `(?:(?<number>(?:\\d )?[13]/[234]|\\d{0,2}[½¼¾]|\\d{1,5}(?:[.,]\\d{1,3})?)|(?<half>meio|meia|half a|half|пів)|(?<one>um|uma|one|a))? ?`
  + `(?<unit>${UNITS.map(([, , words]) => oneOf(words)).join('|')})(?<more> e mei[oa]| and a half)?`
  + `(?: ?[xх] ?(?<after>\\d{1,3})(?: ?(?:${PIECE}))?)?$`, 'u',
);
/** Numbers that say nothing about the amount: "33%", "25 cm", "20x20 cm", "T55", "W2", "tipo 65", "00", "meio gordo". */
const HARMLESS = new RegExp([
  '\\d{1,3}([.,]\\d+)? ?%\\p{L}*', '\\d+([.,]\\d+)?( ?[xх] ?\\d+([.,]\\d+)?){0,2} ?(cm|mm|см|мм)', '[tт]\\d\\d\\d?|w\\d{1,3}|000?',
  '(tipo|type|тип) \\d{1,4}', 'mei[oa] (gord[oa]|sal|amargo|magr[oa])|half fat',
].map((one) => `(?<=^| )(${one})(?= |$)`).join('|'), 'gu');
const EGG_SIZE = /(?<=^| )[cс][0-2](?= |$)/gu;

const DOUBTFUL = new Set(list(`
  one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred half quarter
  um uma dois duas três quatro cinco seis sete oito nove dez onze doze vinte trinta quarenta cinquenta cem meio meia
  один одна одне одно два дві две три чотири четыре пять шість шесть сім семь вісім восемь девять десять двадцять двадцать
  тридцять тридцать сорок пятдесят пятьдесят сто пів пол половина півтора півтори полтора полторы
  dozen dozens duzia duzias дюжина десяток десятки
  x х pack packs multipack twin duo trio par pares pair pairs saqueta saquetas sachets oferta gratis bonus
  para p for faz rende serve serves makes yields ate por per na na на до для з із со с
`));
/** What holds, measures or wraps something. A size in its name isn't how much she buys, but for a number of them. */
const THINGS = new RegExp(`(?<=^| )((${oneOf(`
  copo copinho taca tacinha verrine pote potinho cuvete ramekin tigela balde caixa caixinha saco saquinho garrafa frasco boiao jarro
  forma forminha molde lata tampa tabuleiro prato recipiente biberao seringa balanca luva papel cartolina cartao base
  cup glass pot jar jug bowl bucket box case bag bottle mould mold tin tray pan plate lid tub container shot scale glove paper board
`)})(e?s)?|(${oneOf(`
  garraf caixo embalage dispensador boio carto стакан склянк баночк банк коробк коробок пакет пляшк бутил форм відр ведр миск мішеч мешоч
  контейнер кришк крышк папір бумаг картон рукавичк перчатк ваги весы
`)})\\p{L}*)(?= |$)`, 'u');
const EGGS = new RegExp(`(?<=^| )(${oneOf('ovo ovos egg eggs яйце яйця яєць яйца яиц')})(?= |$)`, 'u');
const ONLY_EGGS = /^(\d{1,3}) \p{L}+$/u;

/** Without capitals and accents, and with one space between words. A sign beside a digit stays, and is then in doubt. */
const tidy = (name: string) => plain(name)
  .replace(/['’ʼ`]/g, '').replace(/[×*]/g, 'x').replace(/[()[\]{}"“”«»„·•|;:!?]/g, ' ')
  .replace(/,(?!\d)|(?<!\d),|(?<=[\p{L}\p{N}%])\.(?=\s|$)|(?<=\p{L}|\s|^)[-–—/&](?=\p{L}|\s|$)/gu, ' ')
  .replace(/\s+/g, ' ').trim();

export function packageIn(name: string): Package | null {
  const text = tidy(name);
  if (ONLY_EGGS.test(text) && EGGS.test(text)) return sound({ amount: Number.parseInt(text, 10), unit: 'piece' });
  const size = SIZE.exec(text);
  // "à" is "for" and "a" is nothing: only the accent tells.
  if (!size || /(^|\s)às?(\s|$)/i.test(name.normalize('NFC'))) return null;
  const rest = text.slice(0, size.index).replace(HARMLESS, ' ').replace(EGGS.test(text) ? EGG_SIZE : /$^/, ' ');
  if (/[\d½¼¾+=~€$<>#@]/.test(rest) || rest.split(/[ /]/).some((word) => DOUBTFUL.has(word))) return null;

  const { before, number, half, one, unit: word, more, after } = size.groups!;
  const [unit, times] = UNITS.find(([, , words]) => list(words).includes(word!))!;
  const wholes = unit === 'kg' || unit === 'L' || times >= 10 && unit === 'piece';
  // "meio quilo" and "dúzia e meia", but only a dozen can go without any number.
  if ((half || one || more) && !wholes) return null;
  if (!number && !half && !one && !more && !(unit === 'piece' && times >= 10)) return null;
  if ((before && after) || ((before || after) && unit === 'piece')) return null;
  // "Ovos 12 L" are large eggs, and "Copos 200 ml" are cups.
  if (unit !== 'piece' && (EGGS.test(text) || THINGS.test(text))) return null;
  const value = half ? 0.5 : number ? valueOf(number, unit) : 1;
  return value === null ? null : sound({ unit, amount: (value + (more ? 0.5 : 0)) * times * Number(before ?? after ?? 1) });
}

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '1/2': 0.5, '1/3': 1 / 3, '1/4': 0.25, '3/4': 0.75 };

/** Null for what can mean two things: "1,000 g" is one gram here and a thousand in England; "2025 г" is a year. */
function valueOf(text: string, unit: Unit): number | null {
  const fraction = Object.keys(FRACTIONS).find((one) => text.endsWith(one));
  if (fraction) return Number(text.slice(0, -fraction.length)) + FRACTIONS[fraction]!;
  if (unit === 'g' || unit === 'ml') {
    if (/^[1-9]\d{0,2}\.\d{3}$/.test(text)) return Number(text.replace('.', ''));
    if (/[.,]\d{3}$/.test(text) || (unit === 'g' && /^(19|20)\d\d$/.test(text))) return null;
  }
  return Number(text.replace(',', '.')) || null;
}

/** Nobody sells part of a piece, or more than 10 kg in grams. */
function sound({ amount, unit }: Package): Package | null {
  const rounded = Math.round(amount * 1e6) / 1e6;
  const most = unit === 'g' || unit === 'ml' ? 10_000 : Infinity;
  return rounded > 0 && rounded <= most && (unit !== 'piece' || Number.isInteger(rounded)) ? { amount: rounded, unit } : null;
}

/** Whether `next` is `name` with less in it: "Farinha T55 1 kg" and "Farinha". Then its package still holds. */
export function sameThing(name: string, next: string): boolean {
  const before = new Set(tidy(name).split(' '));
  const words = tidy(next).split(' ').filter(Boolean);
  return words.length > 0 && words.every((word) => before.has(word)) && !/\d/.test(tidy(next).replace(HARMLESS, ' '));
}

/** For showing a name: "300 g" never breaks between the number and the unit. */
export const together = (name: string) => name.replace(/(\d) (?=\S)/g, '$1\u00a0');
