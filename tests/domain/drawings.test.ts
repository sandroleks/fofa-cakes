import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CAKES } from '../../src/drawings/cakes';
import { cakeDrawing, cakeTint, ingredientDrawing, ingredientTint } from '../../src/drawings/choose';
import { INGREDIENTS } from '../../src/drawings/ingredients';
import { CAKE_TINTS, INGREDIENT_TINTS } from '../../src/drawings/tints';
import { CAKE_CASES, INGREDIENT_CASES } from './drawings.names';

describe('cakeDrawing', () => {
  it.each(CAKE_CASES)('%s (%s) is drawn as %s', (name, type, drawing) => expect(cakeDrawing({ name, type })).toBe(drawing));
});

describe('ingredientDrawing', () => {
  it.each(INGREDIENT_CASES)('%s is drawn as %s', (name, drawing) => expect(ingredientDrawing({ name })).toBe(drawing));
  it('finds a name typed with composed or separate accents', () => {
    expect(ingredientDrawing({ name: 'Йогурт'.normalize('NFD') })).toBe('yoghurt');
    expect(ingredientDrawing({ name: 'Maçã'.normalize('NFD') })).toBe('apple');
  });
});

describe('the drawings', () => {
  const all = { ...CAKES, ...INGREDIENTS };
  const every = [...Object.values(CAKES), ...Object.values(INGREDIENTS)];
  const files = import.meta.glob<string>('../../src/drawings/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

  it('can each be reached by a name', () => {
    expect(new Set(CAKE_CASES.map(([, , drawing]) => drawing)).size).toBe(Object.keys(CAKES).length);
    expect(new Set(INGREDIENT_CASES.map(([, drawing]) => drawing)).size).toBe(Object.keys(INGREDIENTS).length);
    expect(Object.keys(all).length).toBeGreaterThan(50);
  });

  it('have no ids to clash, no text, nothing from elsewhere, and only real numbers', () => {
    for (const draw of every) {
      const svg = renderToStaticMarkup(draw());
      expect(svg).not.toMatch(/\sid=|url\(|href|<text|<image|NaN|undefined|Infinity/);
    }
  });

  it('take their colours from the palette only', () => {
    const outside = Object.entries(files).filter(([path, text]) => !path.endsWith('palette.ts') && /#[0-9a-f]{3,8}\b/i.test(text));
    expect(outside.map(([path]) => path)).toEqual([]);
  });

  it('stand on tints that are in the token file', () => {
    const tokens = readFileSync('src/ui/tokens.css', 'utf8');
    for (const tint of [...Object.values(CAKE_TINTS), ...Object.values(INGREDIENT_TINTS)]) expect(tokens).toContain(`--tint-${tint}:`);
    expect(cakeTint({ name: 'Basque', type: 'cheesecake' })).toBe('var(--tint-apricot)');
    expect(ingredientTint({ name: 'Eggs' })).toBe('var(--tint-butter)');
  });
});
