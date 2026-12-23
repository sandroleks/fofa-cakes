// Movement that only code can start. Its times and its curve are the tokens of tokens.css, so that
// there is one place for them, and "reduce motion" counts here as well: the times of everything
// that travels are 0 then.

const read = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A time from tokens.css, in ms. */
export const time = (name: 'touch' | 'small' | 'page' | 'panel'): number => {
  const text = read(`--time-${name}`);
  // Builds shorten "200ms" to ".2s".
  return Number.parseFloat(text) * (/[^m]s$/.test(text) ? 1000 : 1) || 0;
};

/** From somewhere to its place. */
export const arrive = (element: HTMLElement, from: string, ms = time('small')): Animation =>
  element.animate([{ transform: from }, { transform: 'none' }], { duration: ms, easing: read('--ease') });

export const fadeIn = (element: HTMLElement): Animation =>
  element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: time('touch') });

/**
 * Something has gone, and `element`, which React has let go of, is still seen on its way out. It is
 * only a picture by then: nothing in it can be pressed, focused or heard.
 */
export function leave(element: HTMLElement, into: Element, to?: string): void {
  element.inert = true;
  element.setAttribute('aria-hidden', 'true');
  // The one before it has had its time.
  into.replaceChildren(element);
  const ends = [element.animate([{}, { opacity: 0 }], { duration: to ? time('small') : time('touch'), fill: 'forwards' })];
  if (to) ends.push(element.animate([{}, { transform: to }], { duration: time('small'), easing: read('--ease'), fill: 'forwards' }));
  void Promise.allSettled(ends.map(({ finished }) => finished)).then(() => element.remove());
}
