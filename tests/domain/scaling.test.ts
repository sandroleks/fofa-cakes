import { describe, expect, it } from 'vitest';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake } from '../../src/domain/types';
import { commonSizes, inRange, nameFor, scaledCake } from '../../src/screens/Cake/scaling';

const cake: Cake = {
  ...newCake('c', DEFAULT_SETTINGS), name: 'Lemon cake', version: 3, myPrice: 48, onMenu: true, weightLabel: '1,2 kg', lines: [
    { ingredientId: 'a', amount: 600, unit: 'g' }, { ingredientId: 'b', amount: 3, unit: 'piece' }, { ingredientId: 'c', amount: 0.01, unit: 'g' },
  ],
};

describe('scaledCake', () => {
  it('goes by the area of the tin, in kitchen amounts', () => {
    const scaled = scaledCake(cake, { tin: 22 })!;
    expect(scaled.lines.map(({ amount }) => amount)).toEqual([896, 4.5, 0.01493827160493827]);
    expect(scaled).toMatchObject({ id: 'c', tinCm: 22, name: 'Lemon cake', myPrice: 48 });
  });
  it('multiplies, and leaves the tin alone', () => {
    const scaled = scaledCake({ ...cake, tinCm: null }, { times: 1.5 })!;
    expect(scaled.lines.map(({ amount }) => amount).slice(0, 2)).toEqual([900, 4.5]);
    expect(scaled.tinCm).toBeNull();
  });
  it('needs a size above 0, and another one than now', () => {
    for (const tin of [null, 0, -1, Number.NaN, 18]) expect(scaledCake(cake, { tin })).toBeNull();
    for (const times of [null, 0, 1]) expect(scaledCake(cake, { times })).toBeNull();
  });
});

describe('what can be a size', () => {
  it('is a tin from 5 to 60 cm, or 0,1 to 20 times as much', () => {
    for (const tin of [5, 22.5, 60]) expect(inRange({ tin })).toBe(true);
    for (const tin of [null, Number.NaN, 0, 4.9, 60.1, 999999]) {
      expect(inRange({ tin })).toBe(false);
      expect(scaledCake(cake, { tin })).toBeNull();
    }
    for (const times of [0.1, 20]) expect(inRange({ times })).toBe(true);
    for (const times of [0.09, 20.1]) expect(scaledCake(cake, { times })).toBeNull();
  });
  it('never makes an amount look like 0', () => {
    const tiny = scaledCake({ ...cake, tinCm: 60, lines: [{ ingredientId: 'a', amount: 0.01, unit: 'g' }, { ingredientId: 'a', amount: null, unit: 'g' }] }, { tin: 5 })!;
    expect(tiny.lines.map(({ amount }) => amount)).toEqual([0.001, null]);
  });
});

describe('nameFor', () => {
  it('says the size', () => {
    expect(nameFor(cake, { tin: 22 }, [])).toBe('Lemon cake (22 cm)');
    expect(nameFor(cake, { tin: 22.5 }, [])).toBe('Lemon cake (22,5 cm)');
    expect(nameFor(cake, { times: 1.5 }, [])).toBe('Lemon cake (× 1,5)');
  });
  it('takes the place of the size that is there', () => {
    expect(nameFor({ ...cake, name: 'Lemon cake (18 cm)' }, { tin: 22 }, [])).toBe('Lemon cake (22 cm)');
    expect(nameFor({ ...cake, name: 'Lemon cake 18cm' }, { tin: 22 }, [])).toBe('Lemon cake (22 cm)');
    expect(nameFor({ ...cake, name: 'Lemon cake (× 1,5)' }, { times: 2 }, [])).toBe('Lemon cake (× 2)');
    expect(nameFor({ ...cake, name: '18 cm' }, { tin: 22 }, [])).toBe('18 cm (22 cm)');
  });
  it('is never one she has already', () => {
    expect(nameFor(cake, { tin: 22 }, ['Lemon cake (22 cm)', 'Lemon cake (22 cm) 2'])).toBe('Lemon cake (22 cm) 3');
  });
});

it('offers the tins around the one she has', () => {
  expect(commonSizes(18)).toEqual([16, 20, 22, 24]);
  expect(commonSizes(10)).toEqual([12, 15, 16, 18]);
  expect(commonSizes(30)).toEqual([22, 24, 26, 28]);
});
