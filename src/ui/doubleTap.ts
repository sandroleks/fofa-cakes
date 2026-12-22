// The second tap of a double tap. A panel that opens or closes changes what lies under her
// finger, and without this the second tap would land on it: in a field, on "Close", or on a
// card of the page behind.
//
// Only taps in the same place are ignored. A quick tap somewhere else is meant, so
// "Save" and then "Add ingredient" works as fast as she is.

/** For this long after a panel has opened or closed, in ms. */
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
  if (Math.hypot(event.clientX - guard.x, event.clientY - guard.y) > NEAR) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

// Captured, before anything on the page hears of it. Without "mousedown" nothing gets the focus,
// and without "click" nothing happens. A panel can still be dragged at once.
window.addEventListener('mousedown', ignore, true);
window.addEventListener('click', ignore, true);
window.addEventListener('pointerdown', onDown, true);
window.addEventListener('keydown', () => { last = null; }, true);

/** Call it when a panel opens or closes. After a tap, more taps in that place are ignored for a moment. */
export function ignoreDoubleTap(): void {
  const now = performance.now();
  // Closed by a key, the back button or a drag: nothing to wait for.
  guard = last && now - last.at < OPENED_BY_TAP ? { x: last.x, y: last.y, until: now + WAIT } : null;
}
