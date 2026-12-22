// What a screen hears about a change it made, and what the shell tells her about one that failed.
import { eur } from '../domain/format';
import type { Cake, Ingredient, ShownCake } from '../domain/types';
import type { Entry } from './outbox';

/** `mine` is her version. Saving it again, or something made from it, also clears its draft. */
export type SaveProblem =
  | { kind: 'refused'; message: string; mine?: ShownCake }
  /** `theirs` is null when the cake was deleted elsewhere. Both can go to `keepMine`. */
  | { kind: 'changed-elsewhere'; mine: ShownCake; theirs: Cake | null };

export type SaveOutcome =
  /** An editor that stays open goes on with this cake: it can be saved again. */
  | { kind: 'saved'; cake?: ShownCake }
  /** There was no clear answer. It is kept, shown, and sent again. */
  | { kind: 'waiting'; cake?: ShownCake }
  | SaveProblem;

/** The text for a failed save. */
export function explain(problem: unknown): string {
  return refusedByServer(problem)
    ? 'Couldn’t save. Nothing was changed.'
    : 'Not saved yet. Check your connection and try again.';
}

/** A code means the database or API answered and said no. */
export const refusedByServer = (problem: unknown) =>
  typeof problem === 'object' && problem !== null && 'code' in problem && Boolean(problem.code);

export interface Report {
  /** The change it is about. */
  id: string;
  text: string;
  /** The cake whose unsaved version is kept as a draft. */
  draftOf?: string;
  /** This phone couldn't keep her version. */
  keepOpen: boolean;
  /** She can still choose hers over what the other device saved. */
  choice?: { mine: string; theirs: string };
}

export function reportOf({ id, name, change, failed }: Entry): Report {
  const report: Report = { id, text: `Couldn’t save your change to ${name}.`, keepOpen: false };
  if (change.type === 'cake') {
    return failed?.draft ? { ...report, draftOf: change.cake.id } : { ...report, keepOpen: true };
  }
  if (failed?.kind === 'changed-elsewhere') {
    const choice = { mine: 'Use mine', theirs: 'Keep theirs' };
    if (change.type === 'ingredient') {
      const { item, from } = change;
      const theirs = failed.theirs as Ingredient | null;
      const what = theirs && theirs.price !== from?.price ? `The price of ${name}` : name;
      const mine = theirs?.price === item.price ? '' : ` Yours was ${eur(item.price)}.`;
      return { ...report, text: `${what} was changed on another device.${mine}`, choice };
    }
    if (change.type === 'settings') {
      return { ...report, text: 'Your settings were changed on another device.', choice };
    }
    return {
      ...report, text: `${name} was changed on another device, so it wasn’t deleted.`,
      choice: { mine: 'Delete it', theirs: 'Keep it' },
    };
  }
  if (change.type === 'remove') return { ...report, text: `Couldn’t delete ${name}.` };
  if (change.type === 'restore') return { ...report, text: `Couldn’t bring back ${name}.` };
  return report;
}

/** For an entry that can't be read any more. */
export function brokenReport(id: string, name: string | undefined, draftOf?: string): Report {
  const text = name ? `Couldn’t save your change to ${name}.` : 'Couldn’t save a change you made.';
  return { id, text, draftOf, keepOpen: false };
}
