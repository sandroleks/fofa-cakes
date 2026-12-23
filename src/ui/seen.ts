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
// - on a panel: it stays where it is, but scrolls as a whole, its buttons at the end, with empty room
//   after them, so that everything in it can be brought above any keyboard. Once that has gone, the
//   panel is as before.
//
// The field in use is brought into sight by Safari. How, as seen on iOS 26.5 (tests/ios):
// - It measures where the field is before the page hears of the focus. So nothing may move because of
//   the focus, and a panel that rises has to stand in its place for that moment (Sheet.tsx).
// - Then it pushes the page up, as far as it goes, to put the field in the middle. Under a panel the page
//   goes back at once, and the panel moves as far instead.
// - What the browser says about places counts from the upper edge of what can be seen. That is right.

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

/** Between the upper edge and a panel under it, in px. */
const AIR = 12;

/** How far below its place a panel still is: it may be rising, or gliding. */
const wayOf = (panel: HTMLElement) => new DOMMatrix(getComputedStyle(panel).transform).f;

/** The panel she types in, and where the page behind it was scrolled to when she began. */
let held: { panel: HTMLElement; page: number } | null = null;

/**
 * She begins to type in a panel. It keeps its place and its height, so that nothing moves: Safari has
 * measured already where the field is. But all of it scrolls now, with room after the buttons.
 */
export function holdPanel(panel: HTMLElement): void {
  if (held?.panel === panel) return;
  letGo();
  const { scrollTop } = panel.querySelector('[data-body]')!;
  // Opened over a page that was pushed up already, its upper end is out of sight. Then it is only as
  // high as what can be seen, and scrolled as far, so that its title can be reached.
  const { top, height: high } = panel.getBoundingClientRect();
  const hidden = Math.max(0, AIR - top + wayOf(panel));
  panel.style.height = `${high - hidden}px`;
  panel.setAttribute('data-over', '');
  panel.scrollTop = scrollTop + hidden;
  held = { panel, page: window.scrollY };
}

/** The keyboard has gone: the panel is as high as what it holds again, and shows its title. The page behind it is where it was. */
export function letGo(): void {
  if (!held) return;
  const { panel, page } = held;
  held = null;
  const back = () => {
    // It has lost the room at its end, and may be shorter now.
    const place = Math.min(page, document.documentElement.scrollHeight - document.documentElement.clientHeight);
    if (Math.abs(window.scrollY - place) >= 1) window.scrollTo(0, place);
  };
  back();
  whenQuiet(back);
  // She has closed it: what is still seen of it goes from where it is (leaving.ts).
  if (!panel.closest('dialog[open]')) return;
  const before = panel.getBoundingClientRect().top;
  panel.scrollTop = 0;
  panel.removeAttribute('data-over');
  panel.style.height = '';
  panel.querySelector('[data-body]')!.scrollTop = 0;
  const by = before - panel.getBoundingClientRect().top;
  if (Math.abs(by) >= 1) glide(panel, by);
}

/** By how much a panel can still grow. The room for a message over it stays free. */
function roomOver(panel: HTMLElement): number {
  const top = panel.getBoundingClientRect().top - wayOf(panel);
  return Math.max(0, Math.min(top - panel.parentElement!.firstElementChild!.getBoundingClientRect().bottom, top - AIR));
}

/** What is in the panel goes up by so much: the panel grows as far as it can, and scrolls the rest. Returns by how much it has grown. */
function lift(panel: HTMLElement, by: number): number {
  const higher = Math.max(0, Math.min(by, roomOver(panel)));
  if (higher > 0) panel.style.height = `${panel.getBoundingClientRect().height + higher}px`;
  panel.scrollTop += by - higher;
  return higher;
}

/** Safari pushes the page up to bring the field in use into sight. The page goes back, and what is in the panel goes up as far instead. */
function takeOver(): void {
  if (!held) return;
  const pushed = window.scrollY - held.page;
  if (Math.abs(pushed) < 1) return;
  window.scrollTo(0, held.page);
  lift(held.panel, pushed);
}

/** At least so much of the screen's height any keyboard takes, with Safari's bars over it. */
const TAKEN = 0.5;

/**
 * Safari doesn't push when a panel opens and the keyboard is only just coming. So whatever it has done:
 * if the field in use can't be seen then, it is brought to the middle of what is left.
 */
function lookAfter(): void {
  const field = document.activeElement as HTMLInputElement;
  if (!held?.panel.contains(field) || !field.matches('input, textarea, select')) return;
  const { panel } = held;
  const left = Math.min(window.visualViewport!.height, document.documentElement.clientHeight * (1 - TAKEN));
  const way = wayOf(panel);
  const at = field.getBoundingClientRect();
  const [top, bottom] = [at.top - way, at.bottom - way];
  const label = (field.labels?.[0]?.getBoundingClientRect().top ?? at.top) - way;
  if (bottom + AIR > left || label < Math.max(0, panel.getBoundingClientRect().top - way)) {
    const middle = (top + bottom) / 2 - left / 2;
    // If it is enough to grow, the title stays in sight.
    const room = roomOver(panel);
    const higher = lift(panel, bottom + AIR - left <= room ? Math.min(middle, room) : middle);
    if (higher >= 1) glide(panel, higher);
  }
}

/** So long Safari may still move the page after a field has got the focus, in ms. */
const SETTLING = 1000;
/** If nothing has moved by then, it won't. */
const STILL = 400;
/** And so long after a movement of its own it is quiet. */
const QUIET = 60;

/** Once Safari has done what it does after a field has got the focus, unless she has touched the screen meanwhile. */
function whenQuiet(go: () => void): void {
  const over = new AbortController();
  const { signal } = over;
  let timer = window.setTimeout(go, STILL);
  const again = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(go, QUIET);
  };
  signal.addEventListener('abort', () => window.clearTimeout(timer));
  window.addEventListener('scroll', again, { signal });
  window.visualViewport?.addEventListener('resize', again, { signal });
  for (const hers of ['touchstart', 'focusin']) window.addEventListener(hers, () => over.abort(), { signal, capture: true });
  window.setTimeout(() => over.abort(), SETTLING);
}

/**
 * Brings something on the page to the top of what can be seen, such as the search with its matches.
 * Safari puts the field in the middle a moment later, so then once more.
 */
export function toTop(element: Element): void {
  const go = () => element.scrollIntoView({ block: 'start' });
  go();
  whenQuiet(go);
}

if (IOS) {
  window.addEventListener('scroll', takeOver);
  document.addEventListener('focusin', ({ target }) => {
    const field = target as Element;
    if (!field.matches('input, textarea, select')) return;
    if (held?.panel.contains(field)) whenQuiet(lookAfter);
    // On a page the browser itself knows best what can be seen.
    else if (!field.closest('dialog')) requestAnimationFrame(() => {
      if (document.documentElement.hasAttribute('data-over') && document.activeElement === field) field.scrollIntoView({ block: 'nearest' });
    });
  });
}
