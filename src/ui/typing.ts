// Is she typing: a text field has the focus and the keyboard is open. The focus
// alone doesn't say: Android can close the keyboard and leave the field focused.

/** Inputs that bring up no keyboard. */
const NO_KEYBOARD = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
]);
/** Less than this can be the browser's own bars coming and going, in px. */
const KEYBOARD = 150;
/** The most that has been visible at each width: the screen without a keyboard. */
const tallest = new Map<number, number>();

function keyboardOpen(): boolean {
  const view = window.visualViewport;
  if (!view) return false;
  // Times the scale, so that zooming in with two fingers doesn't count.
  const height = view.height * view.scale;
  const most = Math.max(height, tallest.get(window.innerWidth) ?? 0);
  tallest.set(window.innerWidth, most);
  return most - height > KEYBOARD;
}

function takesText(element: Element | null): boolean {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return !NO_KEYBOARD.has(element.type);
  return element instanceof HTMLElement && element.isContentEditable;
}

export function isTyping(): boolean {
  // Asked first, so that the height is noted while nothing is focused too.
  const open = keyboardOpen();
  return open && takesText(document.activeElement);
}

export function watchTyping(listener: () => void): () => void {
  document.addEventListener('focusin', listener);
  document.addEventListener('focusout', listener);
  window.visualViewport?.addEventListener('resize', listener);
  return () => {
    document.removeEventListener('focusin', listener);
    document.removeEventListener('focusout', listener);
    window.visualViewport?.removeEventListener('resize', listener);
  };
}
