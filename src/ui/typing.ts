// Should the navigation be out of her way? Yes while she types: a text field has
// the focus and the keyboard is open. The focus alone doesn't say: Android can
// close the keyboard and leave the field focused.
//
// It doesn't come back the moment the field loses the focus. That happens in the
// middle of a tap, with the keyboard still up, and the navigation would appear
// under her finger and take the tap. So it waits for the keyboard to go (not for
// ever), and never appears while a finger is down.
//
// The keyboard shows only in the height of the window: the app has Android shrink
// the page for it, and `navigator.virtualKeyboard` then says nothing. So on a
// touch screen, a window made much shorter while she is in a field (split screen)
// counts as a keyboard too. A computer's window never does. On an iPhone the field alone counts, as
// putting the keyboard away also leaves the field there, and its heights are not to be relied on.
//
// Where the keyboard lies over the page, the page hears of it as `data-over`: see seen.ts.

import { useSyncExternalStore } from 'react';
import { fillScreen, IOS, keyboardOpen, leaveScreen } from './seen';

/** Inputs that bring up no keyboard. */
const NO_KEYBOARD = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
]);
/** The longest it stays away once she has left the field, in ms. */
const WAIT = 1000;
/** After a finger lifts, the browser still has its click to deliver, in ms. */
const TAP = 300;
export function takesText(element: Element | null): boolean {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return !NO_KEYBOARD.has(element.type);
  return element instanceof HTMLElement && element.isContentEditable;
}

/** The keyboard has to stay away this long to count as put away, in ms. */
const PUT_AWAY = 400;
/** A keyboard that goes this soon after a turn is taken away by the phone, not by her, in ms. */
const TURN = 1000;

/**
 * Calls `leave` when she puts the keyboard away while `field` has the focus: Android hides it
 * and leaves the cursor where it was. The address bar is too small to count. Turning the phone
 * changes the width, and the phone may show the keyboard once more before it takes it away.
 * When she goes to another app the window loses the focus first or soon after. Returns the
 * function that stops watching.
 */
export function whenKeyboardGoes(field: HTMLElement, leave: () => void): () => void {
  const view = window.visualViewport;
  if (!view) return () => {};
  /** The width at which the keyboard was seen open. */
  let openAt = keyboardOpen() ? window.innerWidth : null;
  let width = window.innerWidth;
  let turned = -Infinity;
  let timer: number | undefined;
  const look = () => {
    window.clearTimeout(timer);
    if (window.innerWidth !== width) [width, turned] = [window.innerWidth, performance.now()];
    if (keyboardOpen()) openAt = width;
    else if (openAt !== width || performance.now() - turned < TURN) openAt = null;
    else {
      timer = window.setTimeout(() => {
        if (document.activeElement === field && document.hasFocus() && document.visibilityState === 'visible') leave();
      }, PUT_AWAY);
    }
  };
  const forget = () => {
    window.clearTimeout(timer);
    openAt = null;
  };
  view.addEventListener('resize', look);
  window.addEventListener('blur', forget);
  document.addEventListener('visibilitychange', forget);
  return () => {
    window.clearTimeout(timer);
    view.removeEventListener('resize', look);
    window.removeEventListener('blur', forget);
    document.removeEventListener('visibilitychange', forget);
  };
}

let away = false;
/** And the keyboard lies over the page. */
let over = false;
/** A finger is down, or has only just lifted. */
let pressed = false;
let release: number | undefined;
/** Set while it waits for the keyboard to go. */
let wait: { until: number; timer: number } | null = null;
const listeners = new Set<() => void>();

function stopWaiting() {
  if (wait) window.clearTimeout(wait.timer);
  wait = null;
}

function update() {
  const field = document.activeElement;
  const inField = takesText(field);
  const open = keyboardOpen() || (IOS && inField);
  const was = away;
  if (open && inField) {
    stopWaiting();
    away = true;
  } else if (away) {
    // She has left the field and the keyboard hasn't gone yet.
    if (open && !wait) wait = { until: Date.now() + WAIT, timer: window.setTimeout(update, WAIT) };
    const gone = !open || (wait !== null && Date.now() >= wait.until);
    if (gone && !pressed) {
      stopWaiting();
      away = false;
    }
  }
  const wasOver = over;
  over = away && IOS;
  const root = document.documentElement;
  if (!over) {
    root.removeAttribute('data-over');
    if (wasOver) leaveScreen();
  } else if (inField) {
    // While she is in a panel, the page behind it stays as it is.
    const dialog = field!.closest('dialog');
    const panel = dialog?.querySelector<HTMLElement>('[data-panel]');
    if (panel) fillScreen(panel);
    else if (!dialog) root.setAttribute('data-over', '');
  }
  if (away !== was || over !== wasOver) listeners.forEach((listener) => listener());
}

function down() {
  window.clearTimeout(release);
  pressed = true;
}

function up() {
  window.clearTimeout(release);
  release = window.setTimeout(() => {
    pressed = false;
    update();
  }, TAP);
}

/** On the way from one field to the next, none has the focus for a moment. An iPhone needn't say that its keyboard stays. */
const left = () => { if (IOS) window.setTimeout(update); else update(); };

const EVENTS = [
  ['focusin', update], ['focusout', left],
  ['pointerdown', down], ['pointerup', up], ['pointercancel', up], ['contextmenu', up],
] as const;

export const isTyping = () => away;

export function watchTyping(listener: () => void): () => void {
  if (listeners.size === 0) {
    // Captured, so that nothing on the page can keep them to itself.
    EVENTS.forEach(([name, handle]) => window.addEventListener(name, handle, true));
    window.visualViewport?.addEventListener('resize', update);
  }
  listeners.add(listener);
  update();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    EVENTS.forEach(([name, handle]) => window.removeEventListener(name, handle, true));
    window.visualViewport?.removeEventListener('resize', update);
    pressed = false;
  };
}

/** True while she types with the keyboard open. */
export const useTyping = (): boolean => useSyncExternalStore(watchTyping, isTyping);

/** True while she types and the keyboard lies over the page: whatever would stay on the screen has gone from it. */
export const isOver = () => over;
export const useOver = (): boolean => useSyncExternalStore(watchTyping, isOver);

const inField = () => {
  const field = document.activeElement;
  return takesText(field) && !(field as HTMLInputElement).readOnly;
};
const watchField = (listener: () => void) => {
  // Later: while the focus moves from one field to the next, none has it.
  const look = () => window.setTimeout(listener);
  document.addEventListener('focusin', look);
  document.addEventListener('focusout', look);
  return () => {
    document.removeEventListener('focusin', look);
    document.removeEventListener('focusout', look);
  };
};

/** True while she is in a text field, with or without a keyboard on the screen. Nothing may take the focus then. */
export const useInField = (): boolean => useSyncExternalStore(watchField, inField);
