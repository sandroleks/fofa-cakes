// What a press does to the focus, in one place.
//
// 1. She is in a field, and taps a button. The browser takes her out of the field as soon as the
//    button goes down, and what she typed is looked at: a message appears, a panel grows, and the
//    button moves away from under her finger. The tap is lost. So here she leaves the field only with
//    the tap itself, right before the button hears of it. If she slides off the button, she leaves the
//    field when the finger lifts. Another field or a list gets the focus at once, or the phone's
//    keyboard and its list wouldn't open: there only the news that she has left the first one waits.
//    By keyboard, and when the phone's keyboard goes, nothing waits.
//
// 2. Safari gives a button no focus when it is pressed: the field she was in only loses it, to
//    nothing. Then nobody knows where she went, and Fofa goes by that: whether Undo takes the place
//    of what she was typing, whether she is on her way to another row, and where the focus goes back
//    to when a panel closes. So here a pressed button gets the focus as in every other browser. It
//    can't be measured before the first press, so this goes by the maker of the browser's engine.
//
// 3. The ring of a keyboard's focus is for those who use one. `data-finger` on the page says that she
//    has used her finger, or a mouse, last.
import './pressing.css';
import { takesText } from './typing';

const PRESSED = 'button:not(:disabled), a[href], summary';
/** These know what to do themselves. */
const FIELDS = 'input, select, textarea';
/** A tap on these leads into a field. */
const LABELS = 'label, [data-field]';

/** (TypeScript doesn't know the option for the ring yet.) */
const focusQuietly = (element: HTMLElement) => element.focus({ preventScroll: true, focusVisible: false } as FocusOptions);

/** The field she is about to leave, and the button she is pressing. Null for a place without a focus. */
let leaving: { field: HTMLElement; to: HTMLElement | null } | null = null;

/** The field she is going on from, by a tap on the next. `left`: she has, and nobody has heard of it yet. */
let going: { field: HTMLElement; left: boolean; next: EventTarget | null } | null = null;

/** Now they hear of it: React's `onBlur` and everyone else. */
function tell(): void {
  if (!going) return;
  const { field, left, next } = going;
  going = null;
  // She may be back already.
  if (!left || !field.isConnected || document.activeElement === field) return;
  field.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: next }));
}

function onFocusOut(event: FocusEvent): void {
  if (!going || going.left || !event.isTrusted || event.target !== going.field) return;
  Object.assign(going, { left: true, next: event.relatedTarget });
  event.stopImmediatePropagation();
}

/** `tapped`: her tap has come. Otherwise she has slid off. */
function leave(tapped: boolean): void {
  tell();
  if (!leaving) return;
  const { field, to } = leaving;
  leaving = null;
  if (document.activeElement !== field) return;
  if (tapped && to?.isConnected) focusQuietly(to);
  // What she pressed is gone, or takes no focus.
  if (document.activeElement === field) field.blur();
}

function onMouseDown(event: MouseEvent): void {
  leave(false);
  // Whoever has prevented it wants the focus to stay where it is.
  if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;
  const { target } = event;
  const field = document.activeElement;
  const next = target.closest(FIELDS);
  if (next) {
    if (next === field || !(field instanceof HTMLElement) || !takesText(field)) return;
    going = { field, left: false, next: null };
    // A finger is up by now, and its click comes in the same moment. A mouse is still down.
    if (!down) setTimeout(() => leave(false));
    return;
  }
  const pressed = target.closest<HTMLElement>(PRESSED);
  const label = pressed ? null : target.closest<HTMLElement>(LABELS);
  if (field instanceof HTMLElement && takesText(field)) {
    // Outside a panel is the dialog itself.
    if (!pressed && !label && !(target instanceof HTMLDialogElement)) return;
    event.preventDefault();
    // Her own field's label, or the unit beside it: she stays.
    const own = label?.contains(field) || (label instanceof HTMLLabelElement && label.control === field);
    if (!own) leaving = { field, to: pressed };
  } else if (pressed && navigator.vendor.startsWith('Apple')) {
    focusQuietly(pressed);
    // Or the browser takes the focus away again.
    event.preventDefault();
  }
}

let down = false;

/** Android's menu for a link would offer to open a screen of Fofa in the browser. Safari's is off in base.css. */
function noLinkMenu(event: MouseEvent) {
  if ((event as PointerEvent).pointerType !== 'touch' || !(event.target instanceof Element)) return;
  if (event.target.closest<HTMLAnchorElement>('a[href]')?.origin === window.location.origin) event.preventDefault();
}

if (typeof window !== 'undefined') {
  // Last of all, once everything on the page has heard of it.
  window.addEventListener('mousedown', onMouseDown);
  // First of all: what she typed is dealt with before what she pressed. If she has slid off, some
  // browsers send the click to whatever holds both places: that is no tap on the button.
  window.addEventListener('click', ({ target }) => leave(Boolean(leaving?.to?.contains(target as Node))), true);
  window.addEventListener('focusout', onFocusOut, true);
  // The click comes in the same moment, if there is one. A computer's list may keep both for itself.
  const soon = () => { setTimeout(() => leave(false)); };
  window.addEventListener('mouseup', soon, true);
  window.addEventListener('pointerdown', () => { down = true; }, true);
  for (const name of ['pointerup', 'pointercancel'] as const) window.addEventListener(name, () => { down = false; }, true);
  // Not a text field's: that comes just before it is left.
  window.addEventListener('change', ({ target }) => { if (target instanceof HTMLSelectElement) tell(); }, true);
  window.addEventListener('keydown', tell, true);
  window.addEventListener('contextmenu', noLinkMenu);
  const finger = (last: boolean) => () => document.documentElement.toggleAttribute('data-finger', last);
  window.addEventListener('pointerdown', finger(true), true);
  window.addEventListener('keydown', finger(false), true);
}
