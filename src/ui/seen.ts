// The part of the screen she can see while the keyboard is open.
//
// On Android the page itself gets smaller (`interactive-widget=resizes-content` in index.html), and
// whatever stands at the bottom moves up with it. Safari leaves the page as high as it was: the
// keyboard lies over it, and the phone may push the page up as well. Only `visualViewport` tells.
//
// So this measures what is out of sight, above and below, and gives it to the styles: `--above`
// and `--below`. Both are 0 where the page has got smaller itself, and without a keyboard.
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
  let [above, below] = [0, 0];
  // Zoomed in, she looks around in the page by herself.
  if (open && view.scale < 1.01) {
    const { top, bottom } = pageRect();
    above = Math.max(0, Math.round(view.offsetTop - top));
    below = Math.max(0, Math.round(bottom - view.offsetTop - view.height));
    // Rounding.
    if (above + below < 2) [above, below] = [0, 0];
  }
  const pill = open && (navigator as { standalone?: boolean }).standalone === false ? PILL : 0;
  const left = above || below || pill ? height(view) - pill : Infinity;
  const values = {
    '--above': above ? `${above}px` : '', '--below': below ? `${below}px` : '', '--pill': pill ? `${pill}px` : '',
    '--low': left <= LOW ? '1' : '', '--lowest': left <= LOWEST ? '1' : '',
  };
  const changed = Object.entries(values).filter(([name, text]) => root.style.getPropertyValue(name) !== text);
  if (changed.length === 0) return;
  const after = [...followers].map((before) => before());
  for (const [name, text] of changed) root.style.setProperty(name, text);
  after.forEach((done) => done());
}

/** Android brings the field in use into sight by itself. Safari does it before anything has moved. */
function reveal() {
  const field = document.activeElement;
  if (field?.matches('input, textarea, select')) field.scrollIntoView({ block: 'nearest' });
}

const isCovered = () => document.documentElement.style.getPropertyValue('--below') !== '';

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
