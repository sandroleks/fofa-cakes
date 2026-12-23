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

/** Along the one curve. With `forwards` it stays where it comes to, for an element that goes. */
export const track = (element: Element, from: Keyframe, to: Keyframe, ms: number, fill: FillMode = 'none'): Animation =>
  element.animate([from, to], { duration: ms, easing: read('--ease'), fill });

/** From somewhere to its place. */
export const arrive = (element: Element, from: string): Animation =>
  track(element, { transform: from }, { transform: 'none' }, time('small'));

/** It begins a touch later, and until then it is seen where it begins. Nothing waits for it. */
export function later(animation: Animation): Animation {
  const { effect } = animation;
  // What has gone stays gone at its end. What stays keeps nothing of its movement.
  effect!.updateTiming({ delay: time('touch'), fill: effect!.getTiming().fill === 'forwards' ? 'both' : 'backwards' });
  return animation;
}

/** On top of whatever else moves it now: from `by` px below its place. */
export const glide = (element: Element, by: number): Animation =>
  element.animate([{ transform: `translateY(${by}px)` }, { transform: 'translateY(0)' }], { duration: time('small'), easing: read('--ease'), composite: 'add' });

/** Straight to nothing, in the time of a touch. */
export const fadeOut = (element: Element, ms = time('touch')): Animation =>
  element.animate([{}, { opacity: 0 }], { duration: ms, fill: 'forwards' });

export const fadeIn = (element: HTMLElement): Animation =>
  element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: time('touch') });

/**
 * Something has gone, and `element`, which React has let go of and the caller has put back on the
 * page, is still seen on its way out. It is only a picture by then: nothing in it can be pressed,
 * focused or heard.
 */
export function leave(element: HTMLElement, to?: string): Animation[] {
  element.inert = true;
  element.setAttribute('aria-hidden', 'true');
  const ends = to ? [fadeOut(element, time('small')), track(element, {}, { transform: to }, time('small'), 'forwards')] : [fadeOut(element)];
  void Promise.allSettled(ends.map(({ finished }) => finished)).then(() => element.remove());
  return ends;
}
