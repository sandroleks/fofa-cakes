// What another hourly rate does to her cakes.
import { costCake, type IngredientLookup } from './cost';
import type { Effects } from './effects';
import { samePrice, shownKeep } from './price';
import type { Cake } from './types';

/** `incomplete` is always empty: a cake without a price has none for another reason. */
export function effectsOfRate<C extends Cake>(
  cakes: readonly C[], lookup: IngredientLookup, from: number, to: number,
): Effects<C> {
  const effects: Effects<C> = { prices: [], keeps: [], incomplete: [] };
  for (const cake of cakes) {
    const was = costCake(cake, lookup, { hourlyRate: from });
    const is = costCake(cake, lookup, { hourlyRate: to });
    if (is.problems.length > 0) continue;
    const own = cake.myPrice !== null;
    const before = own ? shownKeep(was.price, was.total) : was.price;
    const after = own ? shownKeep(is.price, is.total) : is.price;
    if (!samePrice(before, after)) effects[own ? 'keeps' : 'prices'].push({ cake, before, after });
  }
  return effects;
}
