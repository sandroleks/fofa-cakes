// Safari gives a button no focus when it is pressed: the field she was in only loses it, to
// nothing. Then nobody knows where she went, and Fofa goes by that: whether Undo takes the place
// of what she was typing, whether she is on her way to another row, and where the focus goes back
// to when a panel closes. So here a pressed button gets the focus as in every other browser.
//
// It also draws the ring of a keyboard's focus around the first button of a panel that a finger has
// opened. `data-finger` on the page says that she has used her finger, or a mouse, last.
//
// It can't be measured before the first press, so this goes by the maker of the browser's engine.

import './pressing.css';

const PRESSED = 'button, a[href], summary';
/** These know what to do themselves. */
const FIELDS = 'input, select, textarea, label';

function focusPressed(event: MouseEvent) {
  // Whoever has prevented it wants the focus to stay where it is.
  if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;
  const pressed = event.target.closest<HTMLElement>(`${PRESSED}, ${FIELDS}`);
  if (!pressed?.matches(PRESSED)) return;
  // Without the ring, which is for those who use a keyboard. (TypeScript doesn't know it yet.)
  pressed.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  // Or the browser takes the focus away again.
  event.preventDefault();
}

if (typeof window !== 'undefined' && navigator.vendor.startsWith('Apple')) {
  // Last of all, once everything on the page has heard of it.
  window.addEventListener('mousedown', focusPressed);
  const finger = (last: boolean) => () => document.documentElement.toggleAttribute('data-finger', last);
  window.addEventListener('pointerdown', finger(true), true);
  window.addEventListener('keydown', finger(false), true);
}

/** Android's menu for a link would offer to open a screen of Fofa in the browser. Safari's is off in base.css. */
function noLinkMenu(event: MouseEvent) {
  if ((event as PointerEvent).pointerType !== 'touch' || !(event.target instanceof Element)) return;
  if (event.target.closest<HTMLAnchorElement>('a[href]')?.origin === window.location.origin) event.preventDefault();
}
if (typeof window !== 'undefined') window.addEventListener('contextmenu', noLinkMenu);
