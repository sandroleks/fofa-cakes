import { describe, expect, it } from 'vitest';
import { packageIn, sameThing } from '../../src/domain/package';
import { NAMES } from './package.lists';

describe('packageIn', () => {
  it.each(NAMES.map((one) => [one.name, one] as const))('“%s” is right or empty', (name, { package: right, must }) => {
    const found = packageIn(name);
    if (found !== null || must) expect(found).toEqual(right);
  });
  it('reads only the end of a name', () => {
    expect(packageIn('Farinha 1 kg')).toEqual({ amount: 1, unit: 'kg' });
    for (const more of ['T55', 'fina', 'x 10 fatias', '(oferta)', '- saco', '82%', '€']) expect(packageIn(`Farinha 1 kg ${more}`)).toBeNull();
  });
  it('reads nothing when the size is for something else', () => {
    for (const link of ['para', 'p/', 'for', 'faz', 'rende', 'makes', 'até', 'à', 'на', 'до', 'з']) {
      expect(packageIn(`Fermento ${link} 1 kg`)).toBeNull();
      expect(packageIn(`Fermento ${link} farinha 1 kg`)).toBeNull();
    }
  });
  it('reads no more than 10 kg in grams, and no year', () => {
    expect(packageIn('Farinha 10000 g')).toEqual({ amount: 10000, unit: 'g' });
    expect(packageIn('Farinha 10001 g')).toBeNull();
    expect(packageIn('Горіхи 2025 г')).toBeNull();
  });
  it.each(['pack6', '5saq', '3pk', '1kg500', '6un1L', 'cx6', 'two dozen', '2.6', 'c2', 'C3', '25x25x15', '63/73', '+50g'])(
    'reads nothing beside “%s”', (word) => {
      expect(packageIn(`Leite ${word} 1 L`)).toBeNull();
      expect(packageIn(`Leite 1 L ${word}`)).toBeNull();
    },
  );
  it('takes only a count for what holds things', () => {
    for (const thing of ['Copos', 'Copo', 'Taça', 'Caixa bolo', 'Sacos', 'Garrafa', 'Forminhas', 'Formas', 'Moldes', 'Verrines', 'Pote', 'Cuvetes',
      'Ramekins', 'Tigela', 'Balde', 'Cups', 'Glass', 'Boxes', 'Bags', 'Bowl', 'Стакани', 'Коробки', 'Баночки']) {
      expect(packageIn(`${thing} 200ml`)).toBeNull();
      expect(packageIn(`${thing} 1 kg`)).toBeNull();
      expect(packageIn(`${thing} 6 x 1 L`)).toBeNull();
      expect(packageIn(`${thing} 50 un`)).toEqual({ amount: 50, unit: 'piece' });
    }
  });
});

describe('sameThing', () => {
  it('knows a name that only lost its package', () => {
    expect(sameThing('Farinha T55 1 kg', 'Farinha T55')).toBe(true);
    expect(sameThing('Farinha T55 1 kg', 'farinha')).toBe(true);
    expect(sameThing('Farinha 1 kg', 'Fermento')).toBe(false);
    expect(sameThing('Farinha 1 kg', 'Farinha de arroz')).toBe(false);
    expect(sameThing('Farinha 1 kg', '')).toBe(false);
    expect(sameThing('Leite 1 L', 'Leite 1')).toBe(false);
  });
});

// Names put together at random, whose meaning is known because it was there first. A reading of
// the parts, much simpler than the one in package.ts, says what a package can only be.

/** Always the same numbers, so that a failure can be repeated. */
function dice(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { below: (most: number) => Math.floor(next() * most), of: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]! };
}

const LANGUAGES = {
  portuguese: {
    words: ['Farinha', 'Açúcar', 'Leite', 'Manteiga', 'Chocolate', 'Mimosa', 'Continente', 's/ sal', 'em pó', 'de amêndoa', 'fino', 'UHT', 'M/G', 'biológico'],
    kg: ['kg', 'KG', 'Kg.', 'quilos', 'quilo'], g: ['g', 'gr', 'G', 'gramas'], ml: ['ml', 'ML'], L: ['L', 'l', 'lt', 'litros'], piece: ['un', 'un.', 'unidades'],
    dozen: 'dúzias', numbers: ['dois', 'três', 'meia', 'doze', 'meio'], several: ['pack', 'saquetas', 'cx', 'folhas'], links: ['para', 'p/', 'rende', 'até'],
  },
  english: {
    words: ['Flour', 'Sugar', 'Milk', 'Butter', 'dark', 'chocolate', 'unsalted', 'Lidl', 'free range', 'self-raising', 'organic', 'fine', 'w/ salt'],
    kg: ['kg', 'KG', 'kilo'], g: ['g', 'grams', 'G'], ml: ['ml', 'mL'], L: ['L', 'litre', 'l'], piece: ['pcs', 'pieces'],
    dozen: 'dozen', numbers: ['two', 'three', 'half', 'twelve', 'one'], several: ['pack', 'sachets', 'pk', 'sheets'], links: ['for', 'makes'],
  },
  ukrainian: {
    words: ['Борошно', 'Цукор', 'Молоко', 'Масло', 'в/г', 'Сільпо', 'пшеничне', 'дрібний', 'домашнє', 'чорний', 'шоколад', 'без солі'],
    kg: ['кг', 'КГ', 'кг.'], g: ['г', 'гр', 'Г'], ml: ['мл', 'МЛ'], L: ['л', 'Л', 'літра'], piece: ['шт', 'шт.'],
    dozen: 'десятки', numbers: ['два', 'три', 'пів', 'п’ять', 'півтора'], several: ['уп', 'пакетики', 'стіки'], links: ['на', 'до', 'з'],
  },
} as const;

type Expected = { amount: number; unit: string };
/** `size`: the one thing that can be a package. `doubt`: with it, nothing may be read. */
interface Part { text: string; size?: Expected; doubt?: true }

const comma = (value: number) => String(value).replace('.', ',');
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;

describe.each(Object.entries(LANGUAGES))('names put together at random, in %s', (_, language) => {
  const roll = dice(20261222);
  const space = () => roll.of(['', ' ', ' ']);
  const measure = (): { text: string; size: Expected } => {
    const unit = roll.of(['kg', 'g', 'ml', 'L'] as const);
    const amount = roll.of(unit === 'kg' || unit === 'L' ? [0.5, 0.75, 1, 1.5, 2, 5, 10] : [5, 11, 80, 125, 200, 250, 500, 750, 1000]);
    const text = amount === 0.5 && roll.below(3) === 0 ? roll.of(['1/2', '½']) : roll.below(2) ? String(amount) : comma(amount);
    return { text: `${text}${space()}${roll.of(language[unit])}`, size: { amount, unit } };
  };
  const pieces = (): { text: string; size: Expected } => {
    const amount = roll.of([1, 2, 6, 10, 12, 24, 100]);
    return { text: `${amount}${space()}${roll.of(language.piece)}`, size: { amount, unit: 'piece' } };
  };
  const PARTS: (() => Part)[] = [
    measure, measure, pieces,
    () => { const count = roll.of([2, 3, 4, 6, 10, 12]); const { text, size } = measure(); const times = roll.of(['x', ' x ', 'X', ' × ', '*']);
      return { text: roll.below(2) ? `${count}${times}${text}` : `${text.replace(/\.$/, '')}${times}${count}`, size: { ...size, amount: size.amount * count } }; },
    () => { const count = roll.of([1, 2, 3, 5]); const each = language.dozen === 'десятки' ? 10 : 12; return { text: `${count} ${language.dozen}`, size: { amount: count * each, unit: 'piece' } }; },
    // Not amounts.
    () => ({ text: `${roll.of([20, 33, 70, 82.5, 3.6])}${roll.of(['%', ' %'])}` }),
    () => ({ text: roll.of(['T55', 'T65', 'W2', '25 cm', '20x20 cm', '8 mm', '00']) }),
    // Could mean anything.
    () => ({ text: roll.of(language.links), doubt: true }),
    () => ({ text: String(roll.of([2, 6, 12, 55, 100, 2026, 0.5])), doubt: true }),
    () => ({ text: roll.of(language.numbers), doubt: true }),
    () => ({ text: `${roll.of(language.several)}${roll.below(9) + 2}`, doubt: true }),
    () => ({ text: `${roll.below(9) + 2}${space()}${roll.of(language.several)}`, doubt: true }),
    () => ({ text: roll.of(['1kg500', '6un1L', '63/73g', '300g+50g', 'c/6', '(2)', 'L3P2', '2,20€', '8oz', '1.3 fl oz', '5 m', '24h', '1-2 kg', '3x6x200ml', 'nº 6']), doubt: true }),
  ];

  it('are read as they were meant, or not at all', () => {
    let filled = 0;
    let clear = 0;
    for (let round = 0; round < 6000; round += 1) {
      const parts: Part[] = Array.from({ length: roll.below(4) + 1 }, () => ({ text: roll.of(language.words) }));
      for (let more = roll.of([0, 1, 1, 1, 2, 2, 3]); more > 0; more -= 1) parts.splice(roll.below(parts.length + 1), 0, roll.of(PARTS)());
      const name = parts.map(({ text }) => text).join(roll.of([' ', ' ', '  ', ', ']));
      const sizes = parts.flatMap(({ size }) => size ?? []);
      const only = sizes.length === 1 && !parts.some(({ doubt }) => doubt) ? parts.at(-1)!.size ?? null : null;
      const found = packageIn(name);
      if (only) clear += 1;
      if (found) {
        filled += 1;
        expect(only, `“${name}” was read as ${found.amount} ${found.unit}`).not.toBeNull();
        expect(found.unit, name).toBe(only!.unit);
        expect(close(found.amount, only!.amount), `“${name}” was read as ${found.amount}, not ${only!.amount}`).toBe(true);
      }
    }
    // It isn't right because it is always empty.
    expect(filled / clear).toBeGreaterThan(0.95);
  });

  it('are never read when their parts stick together in any way', () => {
    // Anything beside anything, with or without a space. The simple reading: a package is only
    // right when its number is there, and with it at most one other, the count it was multiplied by.
    const bits = ['1', '2', '6', '12', '250', '1,5', '1/2', '1.000', 'x', '/', '+', '-', ',', '.', '(', ')', '%', ' ', ' ', ' ', 'c/',
      ...language.kg, ...language.g, ...language.ml, ...language.L, ...language.piece, ...language.several, ...language.numbers, ...language.words.slice(0, 5)];
    const harmless = /\d+(?:[.,]\d+)?[ ()]*%/g;
    for (let round = 0; round < 20_000; round += 1) {
      const name = Array.from({ length: roll.below(7) + 2 }, () => roll.of(bits)).join(roll.of(['', ' ']));
      const found = packageIn(name);
      if (!found) continue;
      const rest = name.replace(harmless, ' ');
      const said = (rest.match(/\b\d\s+1\/2|\d+\/\d+|\d+(?:[.,]\d+)*/g) ?? []).map((text) => {
        if (text.endsWith('1/2')) return Number(text.slice(0, -3)) + 0.5;
        const thousands = /^\d{1,3}\.\d{3}$/.test(text) && (found.unit === 'g' || found.unit === 'ml');
        return Number(thousands ? text.replace('.', '') : text.replace(',', '.'));
      });
      // Behind the last number there is only its unit.
      const tail = name.slice(name.search(/\d\D*$/) + 1).match(/\p{L}+/gu) ?? [];
      if (said.length > 0) expect(tail.length, `“${name}” was read as ${found.amount} ${found.unit}`).toBeLessThanOrEqual(3);
      const factor = said.length <= 2 ? said.reduce((product, value) => product * value, 1) : Number.NaN;
      const word = said.length === 0 ? [0.5, 1.5, 1] : [1];
      // Two numbers only count as a product when the name says "x".
      if (said.length === 2) expect(/[xх×*]/i.test(rest), `“${name}” was read as ${found.amount} ${found.unit}`).toBe(true);
      expect(word.some((times) => close(found.amount, factor * times)), `“${name}” was read as ${found.amount} ${found.unit}`).toBe(true);
    }
  });
});
