// The keyboard, where it lies over the page.
//
// On Android the page itself gets smaller (`interactive-widget=resizes-content` in index.html), and
// whatever stands at the bottom moves up with it. Safari leaves the page as high as it was: the
// keyboard lies over it, and the phone may push the page up as well, by a distance that nobody can
// rely on: on iOS 26 it is wrong, late, or never told (WebKit 297779, and the owner's own phone).
//
// So nothing at the top of a page goes by that number, and nothing that stays on the screen while she
// scrolls is there while she types over the page (`data-over`, set in typing.ts by where the focus is):
// the bar is part of the page then, the totals stand at its end, and messages wait.
//
// Only panels still need to know what is covered, as they rise from the bottom: `--below`. If that is
// wrong, a panel stands too high or too low, but no part of it can lie over another. `--seen` is how
// much can be seen, which doesn't depend on where the page was pushed.
//
// In a tab, Safari's address floats over the page, just above the keyboard. Nothing tells the page
// about it, so for once this goes by the browser: only Safari on an iPhone or iPad has
// `navigator.standalone`, true when Fofa was opened from the home screen, where there is no address.
//
// `--low` and `--lowest` are 1 when little is left, for more compact styles. Where the page gets
// smaller itself, tokens.css knows that by its height.

/** Less than this can be the browser's own bars coming and going, in px. */
const KEYBOARD = 150;
/** The most that has been visible at each width: the screen without a keyboard. */
const tallest = new Map<number, number>();

/** An iPhone or iPad, whatever the browser is called. There a field in use means that the keyboard is open, over the page. */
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

/** The address with its air, with the air under it less than the buttons have anyway, in px. */
const PILL = 40;
const LOW = 460;
const LOWEST = 400;

/** As high as everything that is fixed to the page. No height of the window says so in every browser. */
let page: HTMLElement | undefined;
function pageRect(): DOMRect {
  if (!page) {
    page = document.createElement('div');
    page.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none';
  }
  if (!page.isConnected) document.body.append(page);
  return page.getBoundingClientRect();
}

/** What is told before the room changes, and answers with what to do right after. */
const followers = new Set<() => () => void>();

/** For something that lies above the keyboard, and should glide to its new place rather than jump there. */
export function followRoom(before: () => () => void): () => void {
  followers.add(before);
  return () => { followers.delete(before); };
}

function measure(view: VisualViewport): void {
  const root = document.documentElement;
  const open = document.body !== null && keyboardOpen();
  let below = 0;
  // Zoomed in, she looks around in the page by herself.
  if (open && view.scale < 1.01) {
    below = Math.max(0, Math.round(pageRect().bottom - view.offsetTop - view.height));
    // Rounding.
    if (below < 2) below = 0;
  }
  const pill = open && (navigator as { standalone?: boolean }).standalone === false ? PILL : 0;
  const left = below || pill ? height(view) - pill : Infinity;
  const values = {
    '--seen': below ? `${Math.round(view.height)}px` : '', '--below': below ? `${below}px` : '', '--pill': pill ? `${pill}px` : '',
    '--low': left <= LOW ? '1' : '', '--lowest': left <= LOWEST ? '1' : '',
  };
  const changed = Object.entries(values).filter(([name, text]) => root.style.getPropertyValue(name) !== text);
  if (changed.length === 0) return;
  const after = [...followers].map((before) => before());
  for (const [name, text] of changed) root.style.setProperty(name, text);
  after.forEach((done) => done());
}

/** Whether the keyboard lies over the page, as far as anybody can tell. */
export const isCovered = (): boolean => IOS || document.documentElement.style.getPropertyValue('--below') !== '';

/** Android brings the field in use into sight by itself. Safari does it before anything has moved. */
function reveal() {
  const field = document.activeElement;
  if (!field?.matches('input, textarea, select')) return;
  const body = field.closest('[data-body]');
  // On a page the browser itself knows best what can be seen.
  if (!body) return field.scrollIntoView({ block: 'nearest' });
  // In a panel only its content moves, by comparing the two: no word of the browser's is needed for that.
  const [inside, at] = [body.getBoundingClientRect(), field.getBoundingClientRect()];
  if (at.top < inside.top + 8) body.scrollTop += at.top - inside.top - 8;
  else if (at.bottom > inside.bottom - 8) body.scrollTop += Math.min(at.bottom - inside.bottom + 8, at.top - inside.top - 8);
}

/** Whoever is about to measure something on the page calls this first: the browser's own news can come later. */
export function followSeen(): void {
  if (window.visualViewport) measure(window.visualViewport);
}

const view = typeof window === 'undefined' ? null : window.visualViewport;
if (view) {
  view.addEventListener('resize', () => {
    measure(view);
    if (isCovered()) reveal();
  });
  view.addEventListener('scroll', followSeen);
  document.addEventListener('focusin', () => { if (isCovered()) requestAnimationFrame(reveal); });
  followSeen();
}
