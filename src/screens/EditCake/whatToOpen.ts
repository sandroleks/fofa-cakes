// What the editor opens with: the stored cake, an empty one, or her unsaved version, which it
// offers first. Only rules: EditCake.tsx shows what comes out of them.
import type { Draft } from '../../data/drafts';
import { newCake } from '../../domain/recipe';
import type { Settings, ShownCake } from '../../domain/types';
import { madeFrom } from '../../domain/versions';
import { isNewer, isOlder, onStored } from './editing';
import type { Opening } from './opening';
import { unfinishedOnly } from './unfinished';
import type { Start } from './useRecipe';

export interface Situation {
  /** Null until the phone has been read. */
  drafts: readonly Draft[] | null;
  cakes: readonly ShownCake[];
  settings: Settings;
  /** The cake in the address. Undefined for a new one. */
  known: string | undefined;
  /** Of that cake, or for the new one. */
  id: string;
  /** For a new cake when `id` is taken. */
  spare: string;
  /** The new cake she was in before a reload. It may be stored by now. */
  noted: string | undefined;
  /** She asked for her version herself. */
  direct: Opening | null;
  /** She only starts with a connection. What she has begun she can always go on with. */
  mayStart: boolean;
}

export type Decision =
  | { kind: 'wait' }
  | { kind: 'form'; start: Start }
  /** `older`: the recipe was changed after that version. `stays`: it is newer than the one she wanted back. */
  | { kind: 'offer'; draft: Draft; older: boolean; stays: boolean }
  | { kind: 'gone' }
  | { kind: 'offline'; cake: ShownCake | undefined };

export function whatToOpen(now: Situation): Decision {
  const { drafts, cakes, settings, known, id, spare, noted, direct, mayStart } = now;
  if (!drafts) return { kind: 'wait' };
  const storedAs = (cakeId: string) => cakes.find((cake) => cake.id === cakeId);

  const open = unfinishedOnly(drafts, cakes, settings).filter(({ cake }) => (known === undefined
    ? cake.id === noted || (cake.version === 0 && !storedAs(cake.id))
    : cake.id === known));
  const takenBack = direct?.cake ? direct : null;
  const stays = takenBack !== null && open.some(({ cake, source }) => source === 'edit' && isNewer(cake, takenBack));
  if (takenBack && !stays) {
    const { cake, base } = takenBack;
    return {
      kind: 'form',
      start: { cake, base: base ?? storedAs(cake.id) ?? newCake(cake.id, settings), began: base, source: 'edit', unsaved: true, toSearch: false },
    };
  }

  const draft = open.find(({ cake }) => cake.id === id) ?? open[0];
  if (draft) {
    const { cake } = draft;
    const older = isBehind(draft, now);
    // A cake that was never saved is only this draft: whoever opens it by its address wants it.
    const only = known !== undefined && !storedAs(known) && cake.version === 0;
    const askedFor = direct !== null && !direct.cake && direct.id === cake.id && !(direct.asks && older);
    return only || askedFor ? { kind: 'form', start: goOnWith(draft, now) } : { kind: 'offer', draft, older, stays };
  }

  const stored = storedAs(id);
  if (known !== undefined && !stored) return { kind: 'gone' };
  if (!mayStart) return { kind: 'offline', cake: known === undefined ? undefined : stored };
  return {
    kind: 'form',
    start: known === undefined ? emptyStart(stored ? spare : id, settings)
      : { cake: stored!, base: stored!, source: 'edit', unsaved: false, toSearch: false },
  };
}

export function emptyStart(id: string, settings: Settings): Start {
  const cake = newCake(id, settings);
  return { cake, base: cake, source: 'edit', unsaved: false, toSearch: false };
}

/** Her version, on the cake as it is stored now when only what this form doesn't show has changed. */
export function goOnWith({ cake, source, base }: Draft, { cakes, drafts, settings }: Pick<Situation, 'cakes' | 'drafts' | 'settings'>): Start {
  const stored = cakes.find(({ id }) => id === cake.id);
  // The saver names the draft of a change that failed after it.
  const failed = drafts?.some((draft) => draft.source === cake.after) ? cake.after : undefined;
  // With rows in it, the next thing is another ingredient.
  const rest = { source, failed, unsaved: true, toSearch: cake.lines.length > 0 };
  const onto = stored && onStored(cake, base, stored);
  return onto
    ? { ...rest, cake: failed ? madeFrom(onto, failed) : onto, base: stored, began: stored }
    : { ...rest, cake, base: stored ?? newCake(cake.id, settings), began: base };
}

/** The recipe was changed after she began this version. */
function isBehind(draft: Draft, { cakes }: Pick<Situation, 'cakes'>): boolean {
  const stored = cakes.find(({ id }) => id === draft.cake.id);
  return isOlder(draft, stored) && !(stored && onStored(draft.cake, draft.base, stored));
}
