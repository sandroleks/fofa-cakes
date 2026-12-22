import type { ReactElement } from 'react';
import almond from './ingredients/almond';
import apple from './ingredients/apple';
import bakingPowder from './ingredients/bakingPowder';
import banana from './ingredients/banana';
import biscuits from './ingredients/biscuits';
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
import cream from './ingredients/cream';
import creamCheese from './ingredients/creamCheese';
import eggs from './ingredients/eggs';
import flour from './ingredients/flour';
import gelatine from './ingredients/gelatine';
import hazelnut from './ingredients/hazelnut';
import honey from './ingredients/honey';
import jar from './ingredients/jar';
import lemon from './ingredients/lemon';
import mascarpone from './ingredients/mascarpone';
import milk from './ingredients/milk';
import oil from './ingredients/oil';
import orange from './ingredients/orange';
import pistachio from './ingredients/pistachio';
import raspberry from './ingredients/raspberry';
import salt from './ingredients/salt';
import strawberry from './ingredients/strawberry';
import sugar from './ingredients/sugar';
import vanilla from './ingredients/vanilla';
import walnut from './ingredients/walnut';
import yoghurt from './ingredients/yoghurt';

/** Every ingredient drawing, 96 × 96. The jar stands for anything else. */
export const INGREDIENTS = {
  flour, sugar, butter, eggs, milk, cream, creamCheese, mascarpone, yoghurt, chocolate, cocoa, coffee,
  vanilla, honey, caramel, salt, bakingPowder, biscuits, gelatine, oil, lemon, orange, strawberry, raspberry,
  blueberry, cherry, banana, apple, coconut, almond, hazelnut, walnut, pistachio, cinnamon, box, jar,
} satisfies Record<string, () => ReactElement>;

export type IngredientDrawingName = keyof typeof INGREDIENTS;
