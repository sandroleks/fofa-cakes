// Safari gives a button no focus when it is pressed: the field she was in only loses it, to
// nothing. Then nobody knows where she went, and Fofa goes by that: whether Undo takes the place
// of what she was typing, whether she is on her way to another row, and where the focus goes back
// to when a panel closes. So here a pressed button gets the focus as in every other browser.
//
// It can't be measured before the first press, so this goes by the maker of the browser's engine.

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

// Last of all, once everything on the page has heard of it.
if (typeof window !== 'undefined' && navigator.vendor.startsWith('Apple')) window.addEventListener('mousedown', focusPressed);

/** Android's menu for a link would offer to open a screen of Fofa in the browser. Safari's is off in base.css. */
function noLinkMenu(event: MouseEvent) {
  if ((event as PointerEvent).pointerType !== 'touch' || !(event.target instanceof Element)) return;
  if (event.target.closest<HTMLAnchorElement>('a[href]')?.origin === window.location.origin) event.preventDefault();
}
if (typeof window !== 'undefined') window.addEventListener('contextmenu', noLinkMenu);

let keys = false;
/** The last thing she used was a keyboard's key that goes from place to place, and not a finger or letters. */
export const byKeyboard = (): boolean => keys;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { keys = false; }, true);
  window.addEventListener('keydown', ({ key, target }) => {
    // Android's keyboard has an Enter as well.
    if (key === 'Tab' || key === 'Escape' || !(target instanceof Element && target.matches(FIELDS))) keys = true;
  }, true);
}
