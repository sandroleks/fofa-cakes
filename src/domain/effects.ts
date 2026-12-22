// What a change to an ingredient does to her cakes.
import { costCake } from './cost';
import { samePrice, shownKeep } from './price';
import type { Cake, Ingredient, Settings } from './types';

/** An amount as she sees it, before and after. Null while the cake couldn't be priced. */
export interface Effect<C extends Cake = Cake> {
  cake: C;
  before: number | null;
  after: number;
}

export interface Effects<C extends Cake = Cake> {
  /** Cakes with the suggested price: the price has changed. */
  prices: Effect<C>[];
  /** Cakes with a price of her own: what she keeps has changed. */
  keeps: Effect<C>[];
  /** Cakes that had a price, and can't be priced any more. */
  incomplete: C[];
}

export function cakesUsing<C extends Cake>(cakes: readonly C[], id: string): C[] {
  return cakes.filter((cake) => cake.lines.some((line) => line.ingredientId === id));
}

/** `ingredients` are those before the change, and `changed` is the one that takes its place there. */
export function effectsOf<C extends Cake>(
  cakes: readonly C[], ingredients: readonly Ingredient[], changed: Ingredient, settings: Pick<Settings, 'hourlyRate'>,
): Effects<C> {
  const byId = new Map(ingredients.map((item) => [item.id, item]));
  const effects: Effects<C> = { prices: [], keeps: [], incomplete: [] };
  for (const cake of cakesUsing(cakes, changed.id)) {
    const was = costCake(cake, (id) => byId.get(id), settings);
    const is = costCake(cake, (id) => (id === changed.id ? changed : byId.get(id)), settings);
    const known = was.problems.length === 0;
    if (is.problems.length > 0) {
      if (known) effects.incomplete.push(cake);
      continue;
    }
    const own = cake.myPrice !== null;
    const before = !known ? null : own ? shownKeep(was.price, was.total) : was.price;
    const after = own ? shownKeep(is.price, is.total) : is.price;
    if (before === null || !samePrice(before, after)) effects[own ? 'keeps' : 'prices'].push({ cake, before, after });
  }
  return effects;
}
