// The second tap of a double tap. A panel that opens or closes, or a screen that opens, changes
// what lies under her finger, and without this the second tap would land on it: in a field, on
// "Close", on a suggested price, or on a card of the page behind.
//
// Only taps in the same place are ignored. A quick tap somewhere else is meant, so
// "Save" and then "Add ingredient" works as fast as she is. What stands inside `data-meant` is
// never ignored: buttons that can only be used once she sees what they are about.

/** For this long after the change, in ms. */
const WAIT = 350;
/** A panel that comes later than this after a tap was opened by something else, in ms. */
const OPENED_BY_TAP = 500;
/** What counts as the same place, in px: about the size of a fingertip. */
const NEAR = 48;

let last: { x: number; y: number; at: number } | null = null;
let guard: { x: number; y: number; until: number } | null = null;

function onDown(event: PointerEvent) {
  if (event.isPrimary) last = { x: event.clientX, y: event.clientY, at: performance.now() };
}

function ignore(event: MouseEvent) {
  if (!guard) return;
  if (performance.now() > guard.until) {
    guard = null;
    return;
  }
  // Without a pointer: Enter, a screen reader, or code.
  if (event.type === 'click' && event.detail === 0) return;
  if (event.target instanceof Element && event.target.closest('[data-meant]')) return;
  if (Math.hypot(event.clientX - guard.x, event.clientY - guard.y) > NEAR) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

// Captured, before anything on the page hears of it. Without "mousedown" nothing gets the focus,
// and without "click" nothing happens. A panel can still be dragged at once.
window.addEventListener('mousedown', ignore, true);
window.addEventListener('click', ignore, true);
window.addEventListener('pointerdown', onDown, true);
// Whoever has typed in between isn't tapping twice.
window.addEventListener('keydown', forgetTap, true);
window.addEventListener('input', forgetTap, true);

/** She went back with the phone's own button or gesture. The next tap is a new one, wherever it is. */
export function forgetTap(): void {
  last = null;
  guard = null;
}

/** Call it when a panel opens or closes, or a screen opens. After a tap, more taps in that place are ignored for a moment. */
export function ignoreDoubleTap(): void {
  const now = performance.now();
  // Closed by a key, the back button or a drag: nothing to wait for.
  guard = last && now - last.at < OPENED_BY_TAP ? { x: last.x, y: last.y, until: now + WAIT } : null;
}
