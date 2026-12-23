// What she sees of a panel that has closed, on its way out.
//
// The panel itself is gone in the moment she closes it: the focus is back, the history is right, and
// her next tap meets what lies under it. Only its picture still moves, over everything else. It is
// made of the panel's own elements, which nobody needs any more, so that it looks the same to the
// last letter. Nothing in it can be pressed, focused or heard.
import { useLayoutEffect, useRef, type RefObject } from 'react';

/** What an element loses with its place on the page. */
interface Kept {
  scrolled: [element: Element, top: number, left: number][];
  /** How far each part that `useLeaving` is told about had moved, and how much of it could be seen. */
  parts: Map<Element, { transform: string; opacity: string }>;
  /** What the keyboard left of the screen: seen.ts takes it back while the picture still moves. */
  seen: [name: string, value: string][];
}

/** `--under` as well: it is worked out where it is written, at the root, and not again below it. */
const SEEN = ['--above', '--below', '--pill', '--low', '--lowest', '--under'];
/** Others look for a panel by these, and labels for their fields. */
const NAMES = ['id', 'for', 'data-panel', 'data-body', 'data-handle', 'data-autofocus', 'data-undo'];

function keep(dialog: Element): Kept {
  const root = getComputedStyle(document.documentElement);
  const all = [...dialog.querySelectorAll('*')];
  return {
    scrolled: all.filter(({ scrollTop, scrollLeft }) => scrollTop || scrollLeft).map((element) => [element, element.scrollTop, element.scrollLeft]),
    parts: new Map(all.filter((element) => element.hasAttribute('data-part')).map((element) => {
      const { transform, opacity } = getComputedStyle(element);
      return [element, { transform, opacity }];
    })),
    seen: SEEN.map((name) => [name, root.getPropertyValue(name)]),
  };
}

function show(dialog: Element, parent: Element | null, { scrolled, parts, seen }: Kept, move: (element: Element) => Animation): void {
  const picture = document.createElement('div');
  // Over a panel that is still open, too. A browser that can't do that shows no picture.
  if (typeof picture.showPopover !== 'function') return;
  picture.className = dialog.className;
  picture.popover = 'manual';
  picture.inert = true;
  picture.setAttribute('aria-hidden', 'true');
  picture.setAttribute('data-leaving', '');
  // It doesn't come again.
  picture.style.animation = 'none';
  for (const [name, value] of seen) picture.style.setProperty(name, value);
  picture.append(...dialog.childNodes);
  // Its message is on the page by now, or in the panel below. Only its room stays.
  picture.querySelector('[data-messages]')?.replaceChildren();
  picture.querySelectorAll('dialog').forEach((inner) => inner.remove());
  for (const element of picture.querySelectorAll('*')) NAMES.forEach((name) => element.removeAttribute(name));
  // Where the panel was, for the styles that come from there. Being on top of the page, it takes no room.
  (parent?.isConnected ? parent : document.body).append(picture);
  picture.showPopover();
  for (const [element, top, left] of scrolled) element.scrollTo({ top, left, behavior: 'instant' });
  // Another panel opens in the same moment: the shade between them stays as it is.
  const next = [...document.querySelectorAll('dialog[open] [data-part="shade"]')].flatMap((shade) => shade.getAnimations())
    .filter(({ currentTime }) => Number(currentTime) < 34);
  next.forEach((animation) => animation.finish());
  if (next.length > 0) picture.querySelector('[data-part="shade"]')?.remove();
  // If the screen changes as well, the two go on over it (base.css). A name may be there only once.
  document.querySelectorAll('[data-leaving] [data-part]').forEach((part) => {
    (part as HTMLElement).style.viewTransitionName = picture.contains(part) && !part.matches('button') ? `leaving-${part.getAttribute('data-part')}` : 'none';
  });
  const moves = [...parts].filter(([element]) => picture.contains(element)).map(([element, { transform, opacity }]) => {
    // From where it is, also when she closes it before it has risen.
    Object.assign((element as HTMLElement).style, { animation: 'none', transition: 'none', transform, opacity });
    return move(element);
  });
  void Promise.allSettled(moves.map(({ finished }) => finished)).then(() => picture.remove());
}

/** The screen under them has changed, and has taken them along. */
export function dropPictures(): void {
  document.querySelectorAll('[popover][data-leaving]').forEach((picture) => picture.remove());
}

/**
 * For a dialog that is only on the page while it is open. When it goes, each element in it with
 * `data-part` leaves by `move`.
 */
export function useLeaving(dialog: RefObject<HTMLElement | null>, move: (element: Element) => Animation): void {
  const here = useRef(false);
  const how = useRef(move);
  useLayoutEffect(() => { how.current = move; });
  useLayoutEffect(() => {
    here.current = true;
    const element = dialog.current!;
    return () => {
      here.current = false;
      const parent = element.parentElement;
      const kept = keep(element);
      // Once React has taken it off the page, and before the page is drawn. (While developing, React
      // only tries this out, and it is still here.)
      queueMicrotask(() => { if (!here.current) show(element, parent, kept, how.current); });
    };
  }, [dialog]);
}
