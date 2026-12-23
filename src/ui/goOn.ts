// Where the keyboard goes on when what had the focus has gone, or leads somewhere else.

/**
 * Puts the focus on `find()`, as soon as that is on the page. `mine`: false once she has gone on by
 * herself, and then it stays where she is.
 */
export function goOnAt(find: () => HTMLElement | null | undefined, mine: () => boolean, frames = 30): void {
  requestAnimationFrame(() => {
    if (!mine()) return;
    const element = find();
    if (!element) {
      if (frames > 0) goOnAt(find, mine, frames - 1);
      return;
    }
    // A heading takes the focus only from here.
    if (element.tabIndex < 0) element.tabIndex = -1;
    element.focus({ preventScroll: element.matches('h1') });
  });
}

/** What had the focus isn't there any more, or is about to go with `place`. */
export const focusLost = (place: string): boolean => {
  const element = document.activeElement;
  return element === null || element === document.body || element.closest(place) !== null;
};

/** The name of the cake that is open beside the list. */
export const openName = (): HTMLElement | null => document.querySelector('[data-both] [data-open] main h1');
