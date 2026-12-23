// What becomes of the open form when a save has its answer. Only rules: useSaving.ts calls them,
// and so do the random tests.
import type { SaveProblem } from '../../data/store';
import { bareCake, type Cake, type ShownCake } from '../../domain/types';
import { sameRecipe } from '../../domain/recipe';
import { asNew, madeFrom, recipeOn } from '../../domain/versions';
import { onStored } from './editing';

export interface Form {
  /** As she sees it. */
  cake: ShownCake;
  /** The stored cake it was made from. */
  began?: Cake;
  /** The last one that was sent. Whether it arrived isn't always known. */
  sent?: Cake;
  /** The change of hers that failed, by its mark. */
  failed?: string;
}

/**
 * Later saves go on from this one, with everything in it that the form doesn't show: she may have
 * changed the price or the menu since the form was opened.
 */
export const goOn = (form: Form, now: ShownCake): Form => ({ ...form, cake: recipeOn(form.cake, now) });

/** `sent` is saved, and is `now`. `isDone`: she hasn't typed on since. */
export function arrived(form: Form, sent: Cake, now: ShownCake): { form: Form; isDone: boolean } {
  return { form: { ...goOn(form, now), began: bareCake(now), failed: undefined }, isDone: sameRecipe(form.cake, sent) };
}

/**
 * It wasn't saved. `again`: only something else was changed on the other device, so both stay, and
 * it is saved once more, over `theirs`. Otherwise she is told, or asked.
 */
export function notSaved(form: Form, problem: SaveProblem): { form: Form; again?: Cake } {
  const { mine } = problem;
  if (problem.kind === 'changed-elsewhere' && problem.theirs) {
    const { theirs } = problem;
    // The one before may have arrived without an answer: then theirs was made from that.
    const merged = onStored(form.cake, form.began, theirs) ?? onStored(form.cake, form.sent, theirs);
    if (merged) return { form: { ...form, cake: madeFrom(merged, problem.mine.after), began: theirs }, again: theirs };
  }
  // With the mark of what failed, so that a later save clears both, also after a restart.
  return { form: mine ? { ...goOn(form, mine), failed: mine.after } : form };
}

/** She was asked, and chose hers. */
export const chosen = (form: Form, theirs: Cake, mine: ShownCake): Form =>
  ({ ...form, cake: madeFrom(recipeOn(form.cake, theirs), mine.after) });

/** The save that waited has arrived by itself. (One that failed goes to `notSaved`.) */
export const hasArrived = (waiting: ShownCake | null, stored: ShownCake | undefined): stored is ShownCake =>
  waiting !== null && stored !== undefined && stored.after !== waiting.after && sameRecipe(stored, waiting);

/** The other device has deleted the cake, and hers goes on as another one. */
export const asAnother = (form: Form, id: string): Form => ({ cake: asNew(form.cake, id), sent: form.sent });
