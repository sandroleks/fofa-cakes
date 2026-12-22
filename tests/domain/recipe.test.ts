import { describe, expect, it } from 'vitest';
import { canSave, checkCake, copyName, duplicateCake, newCake, roundAmount, sameCake, scaleLines, tinFactor } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Ingredient } from '../../src/domain/types';

const flour: Ingredient = {
  id: 'flour', legacyId: null, name: 'Flour', price: 2, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
};
const salt: Ingredient = { ...flour, id: 'salt', name: 'Salt', amount: null, unit: 'g' };
const lookup = (id: string) => [flour, salt].find((item) => item.id === id);
const cake = {
  ...newCake('c1', DEFAULT_SETTINGS), name: 'Lemon cake', version: 3, onMenu: true, legacyId: 'old',
  lines: [{ ingredientId: 'flour', amount: 600, unit: 'g' as const }],
};

describe('new cakes and copies', () => {
  it('starts with her usual costs, off the menu and unsaved', () => {
    expect(newCake('x', { ...DEFAULT_SETTINGS, box: 2 })).toMatchObject({ id: 'x', box: 2, markup: 60, onMenu: false, version: 0, lines: [] });
  });
  it('names copies like the old app', () => {
    expect(copyName('Lemon cake', [])).toBe('Lemon cake (copy)');
    expect(copyName('Lemon cake (copy)', ['Lemon cake (copy)'])).toBe('Lemon cake (copy 2)');
  });
  it('makes a copy a new cake', () => {
    expect(duplicateCake(cake, 'c2', [cake.name])).toMatchObject({ id: 'c2', legacyId: null, version: 0, onMenu: false, name: 'Lemon cake (copy)' });
  });
});

describe('scaling', () => {
  it('scales by tin area and rounds to kitchen amounts', () => {
    const lines = [
      { ingredientId: 'a', amount: 600, unit: 'g' as const }, { ingredientId: 'b', amount: 3, unit: 'piece' as const },
      { ingredientId: 'c', amount: 0.25, unit: 'L' as const }, { ingredientId: 'd', amount: null, unit: 'g' as const },
    ];
    expect(scaleLines(lines, tinFactor(18, 22)).map((line) => line.amount)).toEqual([896, 4.5, 0.373, null]);
  });
  it('never rounds an amount to nothing', () => {
    expect(roundAmount(0.02, 'g')).toBe(0.02);
  });
});

describe('checkCake', () => {
  it('accepts a complete cake', () => expect(canSave(checkCake(cake, lookup))).toBe(true));
  it('names every gap', () => {
    const errors = checkCake({ ...cake, name: ' ', lines: [
      { ingredientId: null, amount: 1, unit: 'g' }, { ingredientId: 'flour', amount: 1, unit: 'ml' },
      { ingredientId: 'salt', amount: 1, unit: 'g' }, { ingredientId: 'flour', amount: null, unit: 'g' },
    ] }, lookup);
    expect(errors).toEqual({ name: 'Enter a cake name.', rows: {
      0: 'Choose an ingredient.', 1: 'Use the same kind of unit as in the pantry (kg).',
      2: 'Enter the package amount of Salt in the pantry.', 3: 'Enter an amount above 0.',
    } });
    expect(canSave(errors)).toBe(false);
    expect(checkCake({ ...cake, lines: [] }, lookup).lines).toBe('Add at least one ingredient.');
  });
});

describe('sameCake', () => {
  it('ignores version and old id, and nothing else', () => {
    expect(sameCake(cake, { ...cake, version: 9, legacyId: null })).toBe(true);
    expect(sameCake(cake, { ...cake, myPrice: 1 })).toBe(false);
    expect(sameCake(cake, { ...cake, lines: [{ ...cake.lines[0]!, amount: 601 }] })).toBe(false);
  });
});
