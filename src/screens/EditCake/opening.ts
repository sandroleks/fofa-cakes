// How the editor is opened from elsewhere with a version of hers, without asking about it first:
// Undo after Cancel, "Look at it" in a message, and coming back from the sign-in page.
import type { Cake, Ingredient, ShownCake } from '../../domain/types';
import { sameCake } from '../../domain/recipe';
import { navigate } from '../../ui/history';

/** A version she takes back. */
export interface TakenBack {
  id: string;
  cake: ShownCake;
  /** The stored cake it was made from. */
  base?: Cake;
  /** The version it goes on from, and so may replace. Any other one is newer, and stays. */
  instead?: Cake;
}

export type Opening =
  | TakenBack
  /** Her newest draft of it. `asks`: only when the stored cake hasn't changed since. */
  | { id: string; asks: boolean; cake?: undefined };

let next: Opening | null = null;
const listeners = new Set<() => void>();

const addressOf = (cake: ShownCake) => (cake.version === 0 ? '/cakes/new' : `/cakes/${cake.id}/edit`);

/** The editor again, with what she gave up. */
export function reopen(cake: ShownCake, from: Pick<TakenBack, 'base' | 'instead'> = {}): void {
  next = { id: cake.id, cake, ...from };
  navigate(addressOf(cake));
  // She may be on that page already.
  listeners.forEach((listener) => listener());
}

/** Whether `now`, an unsaved version of the same cake, is newer than what she takes back. */
export const isNewer = (now: Cake, { id, cake, instead }: TakenBack): boolean =>
  now.id === id && !sameCake(now, cake) && !(instead && sameCake(now, instead));

/** Her unsaved version of a cake is shown at once when its editor opens. */
export function showDraft(id: string, asks = false): void {
  next = { id, asks };
}

/** What the editor of `id` should open with, once. Without an id: of a new cake. */
export function takeOpening(id: string | undefined): Opening | null {
  if (!next || (id !== undefined && next.id !== id)) return null;
  const opening = next;
  next = null;
  return opening;
}

export function onOpening(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// What belongs to this visit of the form, and has to be there again after a reload.

const note = (fields: Record<string, unknown>) =>
  history.replaceState({ ...(history.state as object | null), ...fields }, '');

/** The new cake being entered, so that a reload finds it again. */
export function editingId(): string | undefined {
  const id = (history.state as { editing?: unknown } | null)?.editing;
  return typeof id === 'string' ? id : undefined;
}

export const noteEditing = (id: string): void => note({ editing: id });

/** The ingredients she has added here: one that the database refuses is not in the pantry any more. */
export function addedHere(): Ingredient[] {
  const added = (history.state as { added?: unknown } | null)?.added;
  return Array.isArray(added) ? added as Ingredient[] : [];
}

export const noteAdded = (item: Ingredient): void =>
  note({ added: [...addedHere().filter(({ id }) => id !== item.id), item] });

/** Whether the screen before this one is `path`. Null when this browser can't say. */
export function cameFrom(path: string): boolean | null {
  const { navigation } = window as unknown as {
    navigation?: { currentEntry: { index: number } | null; entries(): { url: string | null }[] };
  };
  if (!navigation?.currentEntry) return null;
  const here = window.location.pathname;
  const before = navigation.entries().slice(0, navigation.currentEntry.index)
    .map(({ url }) => (url ? new URL(url).pathname : null)).findLast((address) => address !== here);
  return before === path;
}
