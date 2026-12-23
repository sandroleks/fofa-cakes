// The only place where a cake gets a version, or the mark of a change (`after`).
//
// The database takes a cake when its version is the stored one, and then writes all of it. So a
// cake may only take on a version together with ALL fields of that version, and what she changed
// goes on top, field by field. A copy that keeps an old price and only takes the new version would
// bring that price back without a question. tests/domain/versions.test.ts watches over this.
import { bareCake, type Cake, type ShownCake } from './types';

/** What the recipe editor shows. */
export const RECIPE = ['name', 'type', 'tinCm', 'box', 'energy', 'delivery', 'labourHours', 'markup', 'lines'] as const satisfies (keyof Cake)[];
/** What other screens change: the price, and what the menu shows. */
export const OUTSIDE = ['myPrice', 'onMenu', 'weightLabel', 'description'] as const satisfies (keyof Cake)[];

type Content = Pick<Cake, (typeof RECIPE)[number] | (typeof OUTSIDE)[number]>;
type Forgotten = Exclude<keyof Cake, keyof Content | 'id' | 'legacyId' | 'version'>;
/** Fails to compile when a cake gets a new field that is in neither list. */
const _all: [Forgotten] extends [never] ? true : Forgotten = true;
void _all;
const CONTENT: readonly (keyof Content)[] = [...RECIPE, ...OUTSIDE];

/** Her changes, on this version: everything else, and the mark, is as it is there. */
export const onVersion = (there: ShownCake, hers: Partial<Content>): ShownCake =>
  ({ ...there, ...Object.fromEntries(CONTENT.filter((field) => field in hers).map((field) => [field, hers[field]])) });

/** Her recipe on this version. What the editor doesn't show, such as the price, is as it is there. */
export const recipeOn = (mine: Cake, there: ShownCake): ShownCake =>
  onVersion(there, Object.fromEntries(RECIPE.map((field) => [field, mine[field]])));

/** This very cake, which has got this version by being stored. */
export const asStored = (cake: ShownCake, version: number): Cake => ({ ...bareCake(cake), version });

/** This very cake, made from the change `id`. Without one, from no change that is still on its way. */
export const madeFrom = (cake: ShownCake, id: string | undefined): ShownCake =>
  (id === undefined ? bareCake(cake) : { ...cake, after: id });

/** One that has never been saved. */
export const asNew = (cake: ShownCake, id: string): Cake => ({ ...bareCake(cake), id, legacyId: null, version: 0 });

/**
 * As it is now, but made from what she saw then, which was something else. The database refuses
 * that, and she is asked. Only for an older version than the one that is stored.
 */
export const asSeenAt = (now: Cake, { version, after }: ShownCake): ShownCake => madeFrom({ ...now, version }, after);
