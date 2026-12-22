// How the editor is opened from elsewhere with a version of hers, without asking about it first:
// Undo after Cancel, "Look at it" in a message, and coming back from the sign-in page.
import type { ShownCake } from '../../domain/types';
import { navigate } from '../../ui/history';

export type Opening =
  /** This very version. */
  | { id: string; cake: ShownCake }
  /** Her newest draft of it. `asks`: only when the stored cake hasn't changed since. */
  | { id: string; asks: boolean; cake?: undefined };

let next: Opening | null = null;
const listeners = new Set<() => void>();

const addressOf = (cake: ShownCake) => (cake.version === 0 ? '/cakes/new' : `/cakes/${cake.id}/edit`);

/** The editor again, with what she gave up. */
export function reopen(cake: ShownCake): void {
  next = { id: cake.id, cake };
  navigate(addressOf(cake));
  // She may be on that page already.
  listeners.forEach((listener) => listener());
}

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

/** The new cake being entered, so that a reload finds it again. */
export function editingId(): string | undefined {
  const id = (history.state as { editing?: unknown } | null)?.editing;
  return typeof id === 'string' ? id : undefined;
}

export function noteEditing(id: string): void {
  history.replaceState({ ...(history.state as object | null), editing: id }, '');
}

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
