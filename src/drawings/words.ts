import { plain } from '../domain/search';

/** A word of a name, in plain letters, and whether she wrote it with a capital. */
interface Word { text: string; capital: boolean }

const WITHOUT = new Set(['sem', 'without', 'без']);
const NOR = new Set(['nem', 'ou', 'or', 'nor', 'ні', 'ни', 'або', 'или']);
/** Between "sem" and what is missing: "sem adição de açúcar". */
const ADDED = new Set(['adicao', 'de', 'added', 'any', 'додавання', 'доданого', 'добавления', 'добавленного']);
/** What people leave out, so "zero açúcar" and "no sugar" are about that and not about the rest. */
const LEFT_OUT = /^(acucar|sugar|gluten|glutens|lactose|lactos|dairy|gordura|fat|цук|сахар|глютен|лактоз)/;

/** What comes before the thing itself: "sem leite de coco" is without coconut too. */
const KINDS: Record<string, RegExp> = {
  leite: /^(coco|amendoa|soja|aveia|arroz|vaca|cabra)/,
  farinha: /^(trigo|amendoa|coco|arroz|milho|aveia)/,
  oleo: /^(coco|amendoim|girassol|palma)/,
  manteiga: /^(cacau|amendoim)/,
  doce: /^leite/,
};
const PARTS = /^(cobertura|recheio|pepitas|raspas|molho|creme|calda|aroma|essencia|base)$/;
/** The same where the thing itself comes last: "without coconut milk", "без кокосового молока". In plain letters, so ї is і. */
const THING = /^(milk|flour|oil|butter|cream|sauce|chips|молока|борошна|муки|масла|оліі)$/;

const FOR = new Set(['para', 'for', plain('для')]);
const OF = new Set(['da', 'do', 'das', 'dos']);
const ARTICLES = new Set(['a', 'o', 'as', 'os', 'the', 'my']);
const TITLES = new Set(['dona', 'sra', 'sr', 'senhora', 'avo', 'tia', 'mae', 'menina', 'prima', 'mrs', 'miss', 'aunt', 'grandma', 'princesa'].map(plain));
/** Names of people that are also something to eat. */
const NAMES = new Set(['mel', 'lima', 'clara', 'cravo', 'amora', 'honey', 'cherry', 'berry', 'olive', 'candy', 'ginger', 'apple']);

function split(name: string): Word[] {
  return name
    // "s/ açúcar" is how a shop writes "sem açúcar".
    .replace(/(^|[\s(])s\//gi, '$1sem ')
    // "п’яна" stays one word.
    .replace(/['’ʼ`]/g, '')
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean)
    .map((word) => ({ text: plain(word), capital: word.charAt(0) !== word.charAt(0).toLowerCase() }));
}

/** The last word of what begins here. After sugar and gluten it is the cake again: "sem glúten de chocolate". */
function endOfThing(words: readonly Word[], start: number): number {
  const text = words[start]?.text ?? '';
  const next = words[start + 1]?.text ?? '';
  const kind = words[start + 2]?.text ?? '';
  if (next === 'de' && (PARTS.test(text) || KINDS[text]?.test(kind))) return start + 2;
  return THING.test(next) && !LEFT_OUT.test(text) ? start + 1 : start;
}

/** Leaves out what a thing is made without: "natas sem açúcar" is cream. */
function dropMissing(words: readonly Word[]): Word[] {
  const kept: Word[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const { text } = words[i]!;
    const next = words[i + 1]?.text ?? '';
    if (WITHOUT.has(text) || ((text === 'no' || text === 'zero' || text === '0') && (LEFT_OUT.test(next) || next === 'added'))) {
      i += 1;
      while (ADDED.has(words[i]?.text ?? '')) i += 1;
      i = endOfThing(words, i);
      while (NOR.has(words[i + 1]?.text ?? '')) i = endOfThing(words, i + 2);
    } else if (text === 'free' && next !== 'range') {
      kept.pop();
    } else if (text === 'zero') {
      if (LEFT_OUT.test(kept.at(-1)?.text ?? '')) kept.pop();
    } else {
      kept.push(words[i]!);
    }
  }
  return kept;
}

/** Leaves out who a cake is for: in "Bolo para a Mel" there is no honey. */
function dropPeople(words: readonly Word[]): Word[] {
  const kept: Word[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const { text } = words[i]!;
    kept.push(words[i]!);
    if (!FOR.has(text) && !OF.has(text)) continue;
    let at = i + 1;
    if (FOR.has(text)) while (ARTICLES.has(words[at]?.text ?? '')) at += 1;
    while (TITLES.has(words[at]?.text ?? '')) at += 1;
    const titled = at > i + 1 && TITLES.has(words[at - 1]!.text);
    const isName = (word: Word | undefined) => word !== undefined && NAMES.has(word.text);
    const word = words[at];
    if (word === undefined) continue;
    if (FOR.has(text) ? word.capital || isName(word) : isName(word) && (word.capital || titled || (text === 'da' && word.text === 'mel'))) {
      i = at;
      // A family name: "para a Ana Lima".
      if (isName(words[i + 1]) && words[i + 1]!.capital) i += 1;
    } else if (word.capital && isName(words[at + 1]) && words[at + 1]!.capital) {
      i = at + 1;
    }
  }
  return kept;
}

/** White chocolate is chocolate, but nothing like the dark drawings. */
function dropWhiteChocolate(words: readonly string[]): string[] {
  const white = (word: string | undefined) => word !== undefined && /^(white|branco|біл|бел)/.test(word);
  const chocolate = (word: string | undefined) => word !== undefined && /^(choc|шоколад)/.test(word);
  return words.filter((word, i) => !(
    (chocolate(word) && (white(words[i - 1]) || words[i + 1] === 'branco')) || (white(word) && (chocolate(words[i + 1]) || chocolate(words[i - 1])))
  ));
}

/** The words of a cake's name that say what it is like. */
export const cakeWords = (name: string): string[] =>
  dropWhiteChocolate(dropPeople(dropMissing(split(name))).map(({ text }) => text));

/** The words of an ingredient's name that say what it is, without what it is for: "caixa para bolo". */
export function ingredientWords(name: string): string[] {
  const words = dropMissing(split(name)).map(({ text }) => text);
  const purpose = words.findIndex((word) => FOR.has(word));
  return purpose > 0 ? words.slice(0, purpose) : words;
}
