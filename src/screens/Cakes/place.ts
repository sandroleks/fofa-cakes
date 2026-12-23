// Where the list of cakes is scrolled to. On a phone it scrolls with the page, and history.ts looks
// after that. Beside a cake it scrolls by itself, in `pane`.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const PLACE = 'fofa-list';
/** How far the list was scrolled when she left it for another page, or loaded Fofa again, as an update does. */
let left = 0;
try {
  left = Number(sessionStorage.getItem(PLACE)) || 0;
} catch {
  // Storage refused: it begins at its top.
}
window.addEventListener('pagehide', () => {
  try {
    sessionStorage.setItem(PLACE, String(left));
  } catch {
    // The same.
  }
});
/** The top bar, in px: what lies under it isn't seen. */
const BAR = 74;

/** `ready`: the cakes are there. `open`: the cake beside it. `searching`, `filtering`: only some of them are shown. */
export function useListPlace(pane: RefObject<HTMLElement | null>, { beside, ready, open, searching, filtering }: {
  beside: boolean;
  ready: boolean;
  open?: string;
  searching: boolean;
  filtering: boolean;
}) {
  /** The first card in sight, and where it stood, as long as the list is still drawn for the width before. */
  const first = useRef<{ card: Element; top: number } | null>(null);

  useEffect(() => {
    const element = pane.current!;
    // The browser tells of a new size first, and only then that the styles for it are others.
    const note = () => {
      const scrolled = element.scrollTop + window.scrollY > 0;
      const card = scrolled ? [...element.querySelectorAll('li')].find((one) => one.getBoundingClientRect().top >= BAR) : undefined;
      first.current = card ? { card, top: card.getBoundingClientRect().top } : null;
    };
    window.addEventListener('resize', note);
    return () => window.removeEventListener('resize', note);
  }, [pane]);

  useLayoutEffect(() => {
    if (!ready) return;
    const was = first.current;
    first.current = null;
    if (was?.card.isConnected) (beside ? pane.current! : window).scrollBy(0, was.card.getBoundingClientRect().top - was.top);
    else if (beside) pane.current!.scrollTop = left;
  }, [pane, beside, ready]);

  useEffect(() => {
    if (!beside) return;
    const element = pane.current!;
    const note = () => { left = element.scrollTop; };
    element.addEventListener('scroll', note, { passive: true });
    return () => element.removeEventListener('scroll', note);
  }, [pane, beside]);

  // Opened by its address, or by going back. One she has chosen here is in sight, and nothing moves.
  // Once for each: afterwards she may scroll and search as she likes. It may come after the others.
  // And once more when she is done with searching, or with a filter.
  const shown = useRef<string>(undefined);
  const narrowed = useRef({ searching, filtering });
  useLayoutEffect(() => {
    const was = narrowed.current;
    narrowed.current = { searching, filtering };
    if (!beside || !open || (was.searching && !searching) || (was.filtering && !filtering)) shown.current = undefined;
    if (!beside || !ready || !open || shown.current === open) return;
    const card = pane.current!.querySelector('[aria-current]');
    if (!card) return;
    shown.current = open;
    const [{ top, bottom }, room] = [card.getBoundingClientRect(), pane.current!.getBoundingClientRect()];
    if (bottom <= room.top + BAR || top >= room.bottom) card.scrollIntoView({ block: 'center' });
  });
}
