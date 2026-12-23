// The keyboard, and whether it lies over the page.
//
// On Android the page itself gets smaller (`interactive-widget=resizes-content` in index.html), and
// whatever stands at the bottom moves up with it. Safari leaves the page as high as it was: the
// keyboard lies over it, and the phone may push the page up as well, by a distance that nobody can
// rely on: on iOS 26 it is wrong, late, or never told (WebKit 297779, and the owner's own phone).
//
// So Fofa never works out where the keyboard is, and nothing that would have to know is on the screen
// while she types over the page. It goes by where the focus is alone (typing.ts), and says so by
// `data-over`:
// - on the page: the bar is part of the page then, the totals stand at its end, and messages wait;
// - on a panel: it fills the screen and scrolls as a whole, its buttons at the end, with empty room
//   after them, so that everything in it can be brought above any keyboard. Once that has gone, the
//   panel is as before.
// The field in use is brought into sight by the browser, which alone knows what can be seen.
import { glide } from './motion';

/** Less than this can be the browser's own bars coming and going, in px. */
const KEYBOARD = 150;
/** The most that has been visible at each width: the screen without a keyboard. */
const tallest = new Map<number, number>();

/**
 * An iPhone or iPad, whatever the browser is called. There a field in use means that the keyboard is
 * open, over the page. Every browser on Android makes the page smaller, so none of this happens there:
 * asked for by name and not by measuring, as in between, the heights there would say so for a moment.
 */
export const IOS = typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none');

/** How much is visible, whether or not she has zoomed in with two fingers. */
const height = (view: VisualViewport) => view.height * view.scale;

export function keyboardOpen(): boolean {
  const view = window.visualViewport;
  if (!view) return false;
  const most = Math.max(height(view), tallest.get(window.innerWidth) ?? 0);
  tallest.set(window.innerWidth, most);
  return most - height(view) > KEYBOARD && window.matchMedia('(pointer: coarse)').matches;
}

/** It may still be rising: that goes on, and on top of it the panel glides to its new place. */
function change(panel: HTMLElement, over: boolean): void {
  const before = panel.getBoundingClientRect().top;
  panel.toggleAttribute('data-over', over);
  const by = before - panel.getBoundingClientRect().top;
  if (Math.abs(by) >= 1) glide(panel, by);
}

/** While she types in it, a panel fills the screen. */
export function fillScreen(panel: HTMLElement): void {
  if (panel.hasAttribute('data-over')) return;
  change(panel, true);
  reveal();
}

/** The keyboard has gone: every panel is as high as what it holds again, at the bottom, and shows its title. */
export function leaveScreen(): void {
  for (const panel of document.querySelectorAll<HTMLElement>('[data-panel][data-over]')) {
    // It has nothing to scroll any more, and what scrolls now begins at its top.
    panel.scrollTop = 0;
    change(panel, false);
    panel.querySelector('[data-body]')!.scrollTop = 0;
  }
}

/** A field at this part of the screen's height is above any keyboard, however far the phone has pushed the page up. */
const SAFE = 0.36;
const LOWEST = 0.47;

function reveal() {
  const field = document.activeElement;
  if (!field?.matches('input, textarea, select')) return;
  const panel = field.closest<HTMLElement>('[data-panel][data-over]');
  if (!panel) return field.scrollIntoView({ block: 'nearest' });
  // With its label. As far as it can go: the first fields of a form stand high enough.
  const label = (field as HTMLInputElement).labels?.[0] ?? field;
  // As if the panel had arrived: it may still be on its way.
  const way = panel.offsetTop - panel.getBoundingClientRect().top;
  const top = Math.min(label.getBoundingClientRect().top, field.getBoundingClientRect().top) + way;
  const bottom = field.getBoundingClientRect().bottom + way;
  if (top < panel.offsetTop || bottom > window.innerHeight * LOWEST) panel.scrollTop += top - window.innerHeight * SAFE;
}

if (typeof document !== 'undefined') {
  document.addEventListener('focusin', () => {
    requestAnimationFrame(() => { if (document.querySelector('[data-over]')) reveal(); });
  });
}
