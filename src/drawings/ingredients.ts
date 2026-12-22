import type { ReactElement } from 'react';
import almond from './ingredients/almond';
import apple from './ingredients/apple';
import bakingPaper from './ingredients/bakingPaper';
import bakingPowder from './ingredients/bakingPowder';
import banana from './ingredients/banana';
import biscuits from './ingredients/biscuits';
import blackberry from './ingredients/blackberry';
import blueberry from './ingredients/blueberry';
import box from './ingredients/box';
import butter from './ingredients/butter';
import caramel from './ingredients/caramel';
import cherry from './ingredients/cherry';
import chocolate from './ingredients/chocolate';
import cinnamon from './ingredients/cinnamon';
import cocoa from './ingredients/cocoa';
import coconut from './ingredients/coconut';
import coffee from './ingredients/coffee';
import condensedMilk from './ingredients/condensedMilk';
import cream from './ingredients/cream';
import creamCheese from './ingredients/creamCheese';
import eggs from './ingredients/eggs';
import flour from './ingredients/flour';
import gelatine from './ingredients/gelatine';
import hazelnut from './ingredients/hazelnut';
import honey from './ingredients/honey';
import jam from './ingredients/jam';
import jar from './ingredients/jar';
import lemon from './ingredients/lemon';
import mango from './ingredients/mango';
import mascarpone from './ingredients/mascarpone';
import milk from './ingredients/milk';
import oil from './ingredients/oil';
import orange from './ingredients/orange';
import passionFruit from './ingredients/passionFruit';
import pastry from './ingredients/pastry';
import peach from './ingredients/peach';
import peanut from './ingredients/peanut';
import pistachio from './ingredients/pistachio';
import raspberry from './ingredients/raspberry';
import salt from './ingredients/salt';
import sourCream from './ingredients/sourCream';
import sprinkles from './ingredients/sprinkles';
import strawberry from './ingredients/strawberry';
import sugar from './ingredients/sugar';
import vanilla from './ingredients/vanilla';
import walnut from './ingredients/walnut';
import yoghurt from './ingredients/yoghurt';

/** Every ingredient drawing, 96 × 96. The jar stands for anything else. */
export const INGREDIENTS = {
  flour, sugar, butter, eggs, milk, condensedMilk, cream, sourCream, creamCheese, mascarpone, yoghurt,
  chocolate, cocoa, coffee, vanilla, honey, caramel, salt, bakingPowder, biscuits, pastry, gelatine, oil,
  jam, lemon, orange, strawberry, raspberry, blackberry, blueberry, cherry, banana, apple, peach, mango,
  passionFruit, coconut, almond, hazelnut, walnut, pistachio, peanut, cinnamon, sprinkles, bakingPaper, box,
  jar,
} satisfies Record<string, () => ReactElement>;

export type IngredientDrawingName = keyof typeof INGREDIENTS;
