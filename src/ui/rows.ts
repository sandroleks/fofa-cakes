// A row she deletes fades, and the others close up; with Undo it is the same the other way round.
//
// Only what she has just done to a row moves a list: call `rowMoves(id)` in the same moment. When
// she searches or filters, or another device changes something, the list is simply the new one.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { arrive, fadeIn, later, leave } from './motion';

interface Seen {
  element: HTMLElement;
  /** Where it was on the glass, also in the middle of a movement. */
  at: DOMRect;
}

/** What she did longer ago than this, in ms, has nothing to do with what changes now. */
const RECENT = 1000;

const lists = new Set<(id: string) => void>();

/** Before she deletes, brings back or adds the thing with this id. */
export function rowMoves(id: string): void {
  lists.forEach((look) => look(id));
}

const seen = (element: HTMLElement): Seen => ({ element, at: element.getBoundingClientRect() });
const isLeaving = (element: Element) => element.hasAttribute('data-leaving');

/** Everything that stands below the list on its page: it goes up and down with the last row. */
function below(list: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (let level: Element = list; level.parentElement && level.tagName !== 'MAIN'; level = level.parentElement) {
    for (let next = level.nextElementSibling; next; next = next.nextElementSibling) {
      if (next instanceof HTMLElement && next.tagName !== 'DIALOG' && !['fixed', 'sticky'].includes(getComputedStyle(next).position)) found.push(next);
    }
  }
  return found;
}

const onGlass = ({ top, bottom }: DOMRect) => bottom > 0 && top < window.innerHeight;
/** The movements of this file, by element: one that begins takes the place of the one before it. */
const moving = new WeakMap<HTMLElement, Animation>();

function slide({ element, at }: Seen, begin: (animation: Animation) => Animation) {
  moving.get(element)?.cancel();
  const now = element.getBoundingClientRect();
  const [dx, dy] = [at.left - now.left, at.top - now.top];
  if ((dx === 0 && dy === 0) || !(onGlass(at) || onGlass(now))) return;
  moving.set(element, begin(arrive(element, `translate(${dx}px, ${dy}px)`)));
}

/** For a list whose children are one row for each of `ids`, in this order. It must be `position: relative`. */
export function useRows<T extends HTMLElement>(ids: readonly string[]): RefObject<T | null> {
  const list = useRef<T>(null);
  const shown = useRef(ids);
  /** As it was before she did something, and to which rows she did it. */
  const before = useRef<{ rows: Map<string, Seen>; below: Seen[]; hers: Set<string>; covered: boolean; time: number } | null>(null);
  /** What she has just done, if it is still about that. */
  const recent = () => (before.current && performance.now() - before.current.time < RECENT ? before.current : null);

  useEffect(() => {
    const look = (id: string) => {
      const element = list.current;
      if (!element) return;
      const rows = [...element.children].filter((child): child is HTMLElement => !isLeaving(child));
      before.current = {
        rows: new Map(shown.current.flatMap((key, index) => (rows[index] ? [[key, seen(rows[index])]] : []))),
        below: below(element).map(seen),
        hers: new Set([...(recent()?.hers ?? []), id]),
        // The panel she deletes it in still lies over the list, and is about to go.
        covered: document.querySelector('dialog[open]') !== null,
        time: performance.now(),
      };
    };
    lists.add(look);
    return () => { lists.delete(look); };
  }, []);

  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = ids;
    if (was.length === ids.length && was.every((id, index) => id === ids[index])) return;
    const from = recent();
    before.current = null;
    const element = list.current;
    const [old, now] = [new Set(was), new Set(ids)];
    const gone = was.filter((id) => !now.has(id));
    if (!from || !element || [...gone, ...ids.filter((id) => !old.has(id))].some((id) => !from.hers.has(id))) return;

    // Otherwise the best of it would be over before she can see the list.
    const begin = from.covered ? later : (animation: Animation) => animation;
    const rows = [...element.children].filter((child): child is HTMLElement => !isLeaving(child));
    ids.forEach((id, index) => {
      const row = rows[index];
      const there = from.rows.get(id);
      if (!row) return;
      if (there) slide({ element: row, at: there.at }, begin);
      else begin(fadeIn(row));
    });
    from.below.forEach((part) => slide(part, begin));

    const place = element.getBoundingClientRect();
    for (const id of gone) {
      const there = from.rows.get(id);
      if (!there || !onGlass(there.at)) continue;
      const { element: row, at } = there;
      row.toggleAttribute('data-leaving', true);
      // It is no row any more for whoever counts them.
      row.removeAttribute('data-row');
      Object.assign(row.style, {
        position: 'absolute', zIndex: '-1', margin: '0',
        top: `${at.top - place.top}px`, left: `${at.left - place.left}px`, width: `${at.width}px`, height: `${at.height}px`,
      });
      element.append(row);
      leave(row).forEach(begin);
    }
  });
  return list;
}
