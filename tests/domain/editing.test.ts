import { describe, expect, it } from 'vitest';
import {
  addLine, capital, convertAmount, isOlder, mostUsed, nameToShow, NOT_A_NUMBER, onStored, putBack, recipeOf, removeLine, setLine, startUnit, tellApart, typeFromName, unitsLike,
} from '../../src/screens/EditCake/editing';
import { recipeOn } from '../../src/domain/versions';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type CakeLine, type Ingredient, type Unit } from '../../src/domain/types';

const item = (name: string, unit: Unit = 'g', deletedAt: string | null = null): Ingredient => ({
  id: name, legacyId: null, name, price: 1, amount: 1, unit, note: '', checkedOn: null, deletedAt,
});
const line = (ingredientId: string, unit: Unit = 'g', amount: number | null = 1): CakeLine => ({ ingredientId, unit, amount });
const cake = (id: string, ...lines: CakeLine[]): Cake => ({ ...newCake(id, DEFAULT_SETTINGS), name: id, version: 1, lines });

describe('the unit a new row starts in', () => {
  it('is what she measures in: g for kg, ml for L, and otherwise the pantry’s', () => {
    expect((['kg', 'g', 'L', 'ml', 'piece'] as const).map((unit) => startUnit(item('x', unit), []))).toEqual(['g', 'g', 'ml', 'ml', 'piece']);
  });
  it('is the one she used last for that ingredient', () => {
    const cakes = [cake('old', line('flour', 'g')), cake('new', line('flour', 'kg')), cake('other', line('sugar', 'g'))];
    expect(startUnit(item('flour', 'kg'), cakes)).toBe('kg');
  });
  it('is never one that no longer fits the pantry', () => {
    expect(startUnit(item('eggs', 'piece'), [cake('old', line('eggs', 'g'))])).toBe('piece');
  });
});

describe('changing the unit', () => {
  it('keeps what the amount means', () => {
    expect(convertAmount(600, 'g', 'kg')).toBe(0.6);
    expect(convertAmount(0.07, 'kg', 'g')).toBe(70);
    expect(convertAmount(0.25, 'L', 'ml')).toBe(250);
    expect(convertAmount(3, 'piece', 'piece')).toBe(3);
  });
  it('leaves an exact amount exact', () => {
    expect(convertAmount(convertAmount(149.38271604938, 'g', 'kg')!, 'kg', 'g')).toBe(149.38271604938);
  });
  it('has nothing to convert without a number, or between kinds that don’t compare', () => {
    expect(convertAmount(null, 'g', 'kg')).toBeNull();
    expect(convertAmount(4, 'g', 'piece')).toBe(4);
  });
  it('offers only units of the same kind', () => {
    expect(unitsLike('kg')).toEqual(['g', 'kg']);
    expect(unitsLike('ml')).toEqual(['ml', 'L']);
    expect(unitsLike('piece')).toEqual(['piece']);
  });
});

describe('what the search shows before she types', () => {
  const pantry = [item('Butter'), item('Eggs'), item('Flour'), item('Gone', 'g', '2026-12-01'), item('Sugar')];
  const cakes = [cake('a', line('Sugar'), line('Flour')), cake('b', line('Sugar'), line('Sugar'), line('Gone')), cake('c', line('Flour'), line('Sugar'))];
  it('is what most of her cakes use, then the rest by name', () => {
    expect(mostUsed(pantry, cakes, []).map(({ name }) => name)).toEqual(['Sugar', 'Flour', 'Butter', 'Eggs']);
  });
  it('leaves out what this cake has', () => {
    expect(mostUsed(pantry, cakes, [line('Sugar')]).map(({ name }) => name)).toEqual(['Flour', 'Butter', 'Eggs']);
  });
});

describe('the type a name suggests', () => {
  it('knows a cheesecake and a dessert, in her languages', () => {
    expect(['Basque cheesecake', 'Чізкейк', 'Tiramisu', 'Mousse de chocolate', 'Pudim'].map(typeFromName))
      .toEqual(['cheesecake', 'cheesecake', 'dessert', 'dessert', 'dessert']);
  });
  it('says nothing about any other name', () => {
    expect(['', 'Lemon cake', 'Anna'].map(typeFromName)).toEqual([null, null, null]);
  });
});

describe('the rows of a recipe', () => {
  const start = recipeOf(cake('c', line('a'), line('b'), line('c')));
  const names = (recipe: typeof start) => recipe.cake.lines.map(({ ingredientId }) => ingredientId);
  it('keep their keys while others come and go', () => {
    const added = addLine(start, line('d'));
    expect(names(added)).toEqual(['a', 'b', 'c', 'd']);
    expect(added.keys.slice(0, 3)).toEqual(start.keys);
    expect(new Set(added.keys).size).toBe(4);
    expect(setLine(added, added.keys[1]!, { amount: 7 }).cake.lines[1]).toEqual(line('b', 'g', 7));
  });
  it('go back to where they were', () => {
    const [, key] = start.keys;
    const less = removeLine(start, key!);
    expect(names(less)).toEqual(['a', 'c']);
    const back = putBack(less, { key: key!, line: line('b'), after: start.keys[0]!, index: 1 });
    expect(names(back)).toEqual(['a', 'b', 'c']);
    expect(back.keys).toEqual(start.keys);
  });
  it('go back behind the row they followed, also when others were added or left', () => {
    const first = removeLine(start, start.keys[2]!);
    const more = addLine(removeLine(first, first.keys[0]!), line('d'));
    expect(names(putBack(more, { key: start.keys[2]!, line: line('c'), after: start.keys[1]!, index: 2 }))).toEqual(['b', 'c', 'd']);
    // The one it followed has gone too: about where it was.
    expect(names(putBack(more, { key: start.keys[0]!, line: line('a'), after: null, index: 0 }))).toEqual(['a', 'b', 'd']);
  });
  it('are never put back twice', () => {
    expect(putBack(start, { key: start.keys[0]!, line: line('a'), after: null, index: 0 })).toBe(start);
  });
});

describe('a draft older than the stored cake', () => {
  const stored = { ...cake('c'), version: 5 };
  it('is one that started from an earlier version', () => {
    expect(isOlder({ cake: { ...stored, version: 4 }, source: 'edit' }, stored)).toBe(true);
    expect(isOlder({ cake: stored, source: 'edit' }, stored)).toBe(false);
    expect(isOlder({ cake: { ...stored, version: 4 }, source: 'edit' }, undefined)).toBe(false);
  });
  it('is not one made on top of her own change that has arrived since', () => {
    expect(isOlder({ cake: { ...stored, version: 4, after: 'x' }, source: 'edit' }, stored)).toBe(false);
    expect(isOlder({ cake: { ...stored, version: 3, after: 'x' }, source: 'edit' }, stored)).toBe(true);
  });
  it('is one whose own change was refused because of the newer one', () => {
    expect(isOlder({ cake: { ...stored, version: 4, after: 'x' }, source: 'x' }, stored)).toBe(true);
  });
});

it('a field without a number can never be saved', () => {
  expect(NOT_A_NUMBER >= 0).toBe(false);
});

it('a package in a name is never torn apart at the end of a line', () => {
  expect(nameToShow('Farinha T55 1 kg')).toBe('Farinha T55 1\u00a0kg');
  expect(nameToShow('Natas 35% 500 ml Parmalat')).toBe('Natas 35% 500\u00a0ml Parmalat');
  expect(nameToShow('Leite 1,5 L')).toBe('Leite 1,5\u00a0L');
  expect(nameToShow('7 grains')).toBe('7 grains');
});

describe('her edit, when the stored cake has changed since', () => {
  const base = { ...cake('c', line('a')), version: 3, myPrice: 65 };
  const mine = { ...base, name: 'Hers' };
  it('goes on the stored one when only what this form doesn’t show has changed', () => {
    const now = { ...base, version: 5, myPrice: 70, onMenu: true, description: 'New', weightLabel: '1 kg' };
    expect(onStored(mine, base, now)).toEqual({ ...now, name: 'Hers' });
    expect(onStored(mine, base, { ...now, after: 'x' })).toEqual({ ...now, name: 'Hers', after: 'x' });
  });
  it('is left to her to decide when the recipe has changed too', () => {
    expect(onStored(mine, base, { ...base, version: 4, tinCm: 24 })).toBeNull();
    expect(onStored(mine, base, { ...base, version: 4, lines: [line('b')] })).toBeNull();
  });
  it('needs to know what she began with', () => {
    expect(onStored(mine, undefined, { ...base, version: 4, myPrice: 70 })).toBeNull();
  });
});

it('a new name for the pantry begins with a capital', () => {
  expect(['farinha', 'óleo', 'мед', 'Ovos', '7up', ''].map(capital)).toEqual(['Farinha', 'Óleo', 'Мед', 'Ovos', '7up', '']);
});

it('her recipe over another device’s keeps what this form doesn’t show', () => {
  const mine = { ...cake('c', line('a')), name: 'Mine', myPrice: null, version: 3 };
  const theirs = { ...cake('c', line('b')), name: 'Theirs', myPrice: 70, onMenu: true, description: 'New', weightLabel: '1 kg', version: 4 };
  expect(recipeOn(mine, theirs)).toEqual({ ...theirs, name: 'Mine', lines: mine.lines });
});

describe('two versions of a recipe', () => {
  const one = { ...cake('Lemon cake', line('a'), line('b')), tinCm: 18, labourHours: 2 };
  it('are told apart by what differs, two things at most', () => {
    expect(tellApart(one, { ...one, name: 'Lime cake', tinCm: 24, labourHours: 3 })).toEqual(['“Lemon cake”, 18 cm', '“Lime cake”, 24 cm']);
    expect(tellApart(one, { ...one, tinCm: null, labourHours: 2.5 })).toEqual(['18 cm, 2 h', 'no tin, 2,5 h']);
    expect(tellApart(one, { ...one, lines: [line('a')] })).toEqual(['2 ingredients', '1 ingredient']);
    expect(tellApart(one, { ...one, markup: 70 })).toEqual(['60 % markup', '70 % markup']);
  });
  it('say how many ingredients they have when only the amounts differ', () => {
    expect(tellApart(one, { ...one, lines: [line('a', 'g', 5), line('b')] })).toEqual(['2 ingredients', '2 ingredients, other amounts']);
  });
});
