// What scaling makes of a cake. The amounts are rounded as a kitchen scale shows them (recipe.ts),
// and what she sees before she decides is worked out from the same amounts that are saved.
import { numberText } from '../../domain/format';
import { scaleLines, tinFactor } from '../../domain/recipe';
import type { Cake } from '../../domain/types';

/** Null while the field holds no number. */
export type Scale = { tin: number | null } | { times: number | null };

/** The cake with its new amounts and tin. Null when `to` isn't a size, or is the one it has. */
export function scaledCake<C extends Cake>(cake: C, to: Scale): C | null {
  const wanted = 'tin' in to ? to.tin : to.times;
  if (wanted === null || !Number.isFinite(wanted) || wanted <= 0) return null;
  const factor = 'tin' in to ? tinFactor(cake.tinCm!, wanted) : wanted;
  if (factor === 1) return null;
  return { ...cake, tinCm: 'tin' in to ? wanted : cake.tinCm, lines: scaleLines(cake.lines, factor) };
}

/** "22 cm", or "× 1,5" */
export const sizeText = (to: Scale) =>
  ('tin' in to ? `${numberText(to.tin ?? 0)} cm` : `× ${numberText(to.times ?? 0)}`);

/** "Lemon cake (18 cm)" -> "Lemon cake (22 cm)". Never a name she has already. */
export function nameFor(cake: Cake, to: Scale, taken: readonly string[]): string {
  const bare = cake.name.trim().replace(/\s+(\(\s*\d+([.,]\d+)?\s*cm\s*\)|\d+([.,]\d+)?\s*cm|\(×\s*\d+([.,]\d+)?\))$/i, '');
  const name = `${bare} (${sizeText(to)})`;
  let candidate = name;
  for (let n = 2; taken.includes(candidate); n += 1) candidate = `${name} ${n}`;
  return candidate;
}

/** Tins as shops sell them. */
const TINS = [10, 12, 15, 16, 18, 20, 22, 24, 26, 28, 30];

/** Four other sizes, close to the one she has: one smaller, and three larger where there are. */
export function commonSizes(tinCm: number): number[] {
  const others = TINS.filter((size) => size !== tinCm);
  const smaller = others.filter((size) => size < tinCm).length;
  const start = Math.min(Math.max(smaller - 1, 0), others.length - 4);
  return others.slice(start, start + 4);
}

/** The same for a cake without a tin. */
export const COMMON_TIMES = [0.5, 1.5, 2, 3];
