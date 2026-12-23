import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useReducer, useRef, useState,
  type MouseEvent, type PointerEvent, type ReactNode,
} from 'react';
import { useLocation } from 'wouter';
import { arrive, fadeIn, leave, time } from './motion';
import styles from './Toast.module.css';
import { useOver } from './typing';

export interface ToastOptions {
  /** Text only. A component may choose the words by the screen she is on. */
  text: ReactNode;
  /** Adds an Undo button. It reports its own failures. */
  undo?: () => void | Promise<void>;
  /**
   * A button that goes on from here, on a plain message: "Add another". On the page `on` it stays
   * for as long as she does, and comes back when a message that took its place has gone.
   */
  next?: { text: string; on: string; run: () => void };
  /** The id of what Undo changes. A field can tell from it whether its own text is about to go. */
  about?: string;
  /**
   * For a plain message: it takes the place of one with Undo at once instead of waiting for it, as
   * "Lemon cake saved" after "Flour removed". That one comes back with the time it had left.
   */
  ahead?: boolean;
  tone?: 'plain' | 'problem';
}

interface Item extends ToastOptions {
  id: number;
  /** Time still to show, in ms. */
  left: number;
  /** Its time is over, and it is only still there because she is on its page. */
  over?: boolean;
}

/** How long a problem stays readable before a newer Undo takes its place, in ms. */
const PROBLEM = 4_000;
const DURATION = { problem: 6_000, plain: 6_000, undo: 10_000 };
/** A message with something to press stays longer. */
const lasts = (item: ToastOptions) => (item.next ? DURATION.undo : DURATION[kind(item)]);

/** The toast on screen, and those waiting for it to end. */
interface Queue {
  shown: Item | null;
  undo: Item | null;
  plain: Item | null;
}

const kind = (item: ToastOptions) => (item.tone === 'problem' ? 'problem' : item.undo ? 'undo' : 'plain');

type Change = { add: Item } | { done: number } | { over: number } | { withdraw: number } | 'news read';

function change(queue: Queue, action: Change): Queue {
  if (action === 'news read') {
    const plain = queue.shown && kind(queue.shown) === 'plain';
    return plain ? { shown: queue.undo, undo: null, plain: null } : { ...queue, plain: null };
  }
  if ('over' in action) {
    return queue.shown?.id === action.over ? { ...queue, shown: { ...queue.shown, over: true } } : queue;
  }
  if ('withdraw' in action) {
    const { shown, undo, plain } = queue;
    const isIt = (item: Item | null) => item?.id === action.withdraw;
    if (isIt(shown)) return change(queue, { done: action.withdraw });
    return isIt(undo) || isIt(plain) ? { shown, undo: isIt(undo) ? null : undo, plain: isIt(plain) ? null : plain } : queue;
  }
  if ('done' in action) {
    if (queue.shown?.id !== action.done) return queue;
    return queue.undo
      ? { shown: queue.undo, undo: null, plain: queue.plain }
      : { shown: queue.plain, undo: null, plain: null };
  }
  const item = action.add;
  const { shown } = queue;
  /** One that leads on waits for its page again. */
  const plain = shown?.next ? shown : queue.plain;
  switch (kind(item)) {
    // At once; a running Undo comes back afterwards.
    case 'problem':
      return { plain, shown: item, undo: shown && kind(shown) === 'undo' ? shown : queue.undo };
    // The newest thing she did is the one to undo. A problem is read first.
    case 'undo':
      return shown && kind(shown) === 'problem'
        ? { ...queue, undo: item }
        : { plain, shown: item, undo: null };
    // Waits rather than take the place of an Undo or a problem, unless it may go first.
    case 'plain':
      if (item.ahead && shown && kind(shown) === 'undo') return { ...queue, shown: item, undo: shown };
      return shown && kind(shown) !== 'plain' ? { ...queue, plain: item } : { ...queue, plain, shown: item };
  }
}

/** Returns a function that takes the message away again: what it says turned out not to be true. */
type Show = (options: ToastOptions) => () => void;

interface Places {
  /** The topmost open sheet, or null. The toast shows there. */
  top: string | null;
  add: (place: string) => () => void;
  view: ReactNode;
  problem: boolean;
}

const ShowContext = createContext<Show | null>(null);
const ReadContext = createContext<() => void>(() => {});
const PlacesContext = createContext<Places | null>(null);
const UndoContext = createContext(false);
let count = 0;

/** `const toast = useToast(); toast({ text: 'Price saved', undo })` */
export function useToast(): Show {
  const show = useContext(ShowContext);
  if (!show) throw new Error('useToast needs a ToastProvider around it');
  return show;
}

/** Takes away what only told her something, for a screen that begins something new. Undo stays. */
export const useNewsRead = (): (() => void) => useContext(ReadContext);

/** True while something can still be undone. A reload would take that away. */
export const useUndoOffered = (): boolean => useContext(UndoContext);

/** Shows one toast at a time, above the navigation or over the open sheet. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [queue, dispatch] = useReducer(change, { shown: null, undo: null, plain: null });
  const [sheets, setSheets] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const top = sheets.at(-1) ?? null;
  const item = queue.shown;
  // While she types it may be out of sight: Undo waits for her.
  const paused = useOver() || focused || touched;
  const [location] = useLocation();
  const stays = item?.next?.on === location;

  const show = useCallback<Show>((options) => {
    count += 1;
    const id = count;
    dispatch({ add: { ...options, id, left: lasts(options) } });
    return () => dispatch({ withdraw: id });
  }, []);
  const read = useCallback(() => dispatch('news read'), []);
  const add = useCallback((place: string) => {
    setSheets((now) => [...now, place]);
    return () => setSheets((now) => now.filter((other) => other !== place));
  }, []);

  // A toast that moved or changed is no longer the one she was holding.
  useLayoutEffect(() => {
    setFocused(false);
    setTouched(false);
  }, [item?.id, top]);

  // An Undo raised after this problem is waiting for it: the problem ends sooner.
  // (One that the problem interrupted is older, and waits for all of it.)
  const hurried = item?.tone === 'problem' && queue.undo !== null && queue.undo.id > item.id;

  // The clock is kept here, so the time left survives a move into a sheet.
  useEffect(() => {
    if (!item || paused || (item.over && stays)) return;
    const started = Date.now();
    const wait = item.over ? 0 : hurried ? Math.max(0, item.left - (DURATION.problem - PROBLEM)) : item.left;
    const timer = window.setTimeout(() => dispatch(stays ? { over: item.id } : { done: item.id }), wait);
    return () => {
      window.clearTimeout(timer);
      item.left = Math.max(0, item.left - (Date.now() - started));
    };
  }, [item, paused, hurried, stays]);

  const id = item?.id;
  const swipe = useSwipeAway(() => { if (id !== undefined) dispatch({ done: id }); });
  // It comes from the edge it lies at. One that only moves into a panel, or out of it, is there already.
  const element = useRef<HTMLDivElement>(null);
  const last = useRef<{ id: number; element: HTMLElement; leaving: Element } | null>(null);
  useLayoutEffect(() => {
    const [was, now] = [last.current, element.current];
    if (was && was.id !== id) {
      const way = swipe.way();
      // The same words again would only blur into each other.
      if (was.leaving.isConnected && was.element.textContent !== now?.textContent) {
        // The one before it has had its time.
        was.leaving.replaceChildren(was.element);
        leave(was.element, way);
      }
    }
    last.current = now && id !== undefined
      ? { id, element: now, leaving: now.closest('[data-messages]')!.querySelector('[data-leaving]')! } : null;
    if (!now || was?.id === id) return;
    const { top: edge } = now.getBoundingClientRect();
    // From the top edge where it touches that. Never over a button beside or above it.
    arrive(now, `translateY(${edge < 16 ? -edge : 16}px)`);
    fadeIn(now);
  }, [id, top, swipe]);

  const release = () => setTouched(false);
  const view = item && (
    <div
      key={item.id}
      ref={element}
      className={item.tone === 'problem' ? `${styles.toast} ${styles.problem}` : styles.toast}
      data-over={item.over}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPointerDown={(event) => { setTouched(true); swipe.down(event); }}
      onPointerMove={swipe.move}
      onPointerUp={(event) => { release(); swipe.up(event); }}
      onPointerCancel={(event) => { release(); swipe.cancel(event); }}
      onPointerLeave={release}
      onClickCapture={swipe.click}
    >
      <span className={styles.text}>{item.text}</span>
      {item.next && (
        <button type="button" className={styles.undo}
          onClick={() => { dispatch({ done: item.id }); item.next?.run(); }}>
          {item.next.text}
        </button>
      )}
      {item.undo && (
        <button type="button" className={styles.undo} data-undo={item.about ?? ''}
          onClick={() => { dispatch({ done: item.id }); void item.undo?.(); }}>
          Undo
        </button>
      )}
    </div>
  );
  const problem = item?.tone === 'problem';

  return (
    <ShowContext value={show}>
      <PlacesContext value={{ top, add, view, problem }}>
        <UndoContext value={Boolean(item?.undo ?? queue.undo)}>
          <ReadContext value={read}>{children}</ReadContext>
        </UndoContext>
        <Regions here={top === null} />
      </PlacesContext>
    </ShowContext>
  );
}

/**
 * Sideways by more than this it is meant, and no tap, in px: until then the browsers send a click, and
 * a finger on Undo often slides a little.
 */
const MEANT = 16;
/** Faster than this it goes, also after a short way, in px per ms. */
const FLICK = 0.4;

/** A message follows the finger sideways. Past a third of its width, or flicked, it goes; otherwise it comes back. */
function useSwipeAway(away: () => void) {
  const go = useRef(away);
  useLayoutEffect(() => { go.current = away; });
  const [swipe] = useState(() => {
    let drag: { id: number; x: number; y: number; at: number; time: number; speed: number; from: number | null } | null = null;
    let dragged = false;
    let way: string | undefined;
    const back = (element: HTMLElement) => {
      const from = element.style.transform;
      element.style.transform = '';
      element.style.opacity = '';
      if (from) arrive(element, from);
    };
    return {
      /** Where the message that has just gone was swiped to. */
      way() {
        const to = way;
        way = undefined;
        return to;
      },
      down(event: PointerEvent<HTMLElement>) {
        if (!event.isPrimary) return;
        dragged = false;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.clientX, time: event.timeStamp, speed: 0, from: null };
      },
      move(event: PointerEvent<HTMLElement>) {
        if (drag?.id !== event.pointerId) return;
        const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
        const element = event.currentTarget;
        if (drag.from === null) {
          if (Math.abs(dx) < MEANT || Math.abs(dx) < Math.abs(dy)) return;
          // It begins to follow where the finger is by now, so that it doesn't jump.
          drag.from = event.clientX;
          dragged = true;
          element.setPointerCapture(event.pointerId);
          element.getAnimations().forEach((animation) => animation.finish());
        }
        if (event.timeStamp > drag.time) drag.speed = (event.clientX - drag.at) / (event.timeStamp - drag.time);
        drag.at = event.clientX;
        drag.time = event.timeStamp;
        const way = event.clientX - drag.from;
        element.style.transform = `translateX(${way}px)`;
        element.style.opacity = String(Math.max(0.2, 1 - Math.abs(way) / element.offsetWidth));
      },
      up(event: PointerEvent<HTMLElement>) {
        if (drag?.id !== event.pointerId) return;
        const { from, x, speed, time: moved } = drag;
        drag = null;
        if (from === null) return;
        const dx = event.clientX - x;
        const flicked = Math.abs(speed) > FLICK && Math.sign(speed) === Math.sign(dx) && event.timeStamp - moved < 100;
        if (Math.abs(dx) < event.currentTarget.offsetWidth / 3 && !flicked) return back(event.currentTarget);
        // Without movement it only fades.
        way = time('small') > 0 ? `translateX(${Math.sign(dx) * 110}%)` : undefined;
        go.current();
      },
      cancel(event: PointerEvent<HTMLElement>) {
        if (drag?.id !== event.pointerId) return;
        const { from } = drag;
        drag = null;
        if (from !== null) back(event.currentTarget);
      },
      /** The finger that pulled it presses nothing when it lifts. */
      click(event: MouseEvent) {
        if (!dragged || event.detail === 0) return;
        dragged = false;
        event.preventDefault();
        event.stopPropagation();
      },
    };
  });
  return swipe;
}

/** A sheet's own place for toasts: everything outside a modal dialog is inert. */
export function ToastSlot() {
  const id = useId();
  const { top, add } = useContext(PlacesContext)!;
  useLayoutEffect(() => add(id), [add, id]);
  return <Regions here={top === id} inSheet />;
}

/** Always there, so that screen readers notice what appears inside. */
function Regions({ here, inSheet }: { here: boolean; inSheet?: boolean }) {
  const { view, problem } = useContext(PlacesContext)!;
  return (
    <div className={inSheet ? `${styles.place} ${styles.inSheet}` : styles.place} data-messages>
      {/* Where one that has gone fades out. React puts nothing in it. */}
      <div className={styles.leaving} data-leaving />
      <div role="status">{here && !problem && view}</div>
      <div aria-live="assertive">{here && problem && <div role="alert">{view}</div>}</div>
    </div>
  );
}

/** Room for fewer letters of the name than this, in px, and the rest goes on the next lines. */
const LITTLE = 60;

/**
 * A message about a thing by its name: `<About name={cake.name}>: price saved</About>`. A long name
 * is cut with "…", so that the message stays one line. Screen readers get all of it.
 */
export function About({ name, children }: { name: string; children: ReactNode }) {
  const place = useRef<HTMLSpanElement>(null);
  const rest = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(name);
  // By measuring the letters: `text-overflow` would leave a gap between the "…" and what follows.
  useLayoutEffect(() => {
    const element = place.current!;
    const pen = document.createElement('canvas').getContext('2d')!;
    const fit = () => {
      // Not `font`: that is empty as soon as the digits are set to be equally wide.
      const { fontWeight, fontSize, fontFamily } = getComputedStyle(element);
      pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
      const wide = (text: string) => pen.measureText(text).width;
      const said = rest.current!.textContent ?? '';
      const beside = element.clientWidth - wide(said) - 1;
      // On a very narrow screen only its first sign, the colon, stays beside the name.
      const room = beside >= LITTLE ? beside : element.clientWidth - wide(said.slice(0, 1)) - 1;
      let letters = [...name];
      if (wide(name) > room) {
        while (letters.length > 1 && wide(`${letters.join('').trimEnd()}…`) > room) letters = letters.slice(0, -1);
        setCut(`${letters.join('').trimEnd()}…`);
      } else setCut(name);
    };
    fit();
    // It moves to another place on another page, and the font may still be on its way.
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    void document.fonts.ready.then(fit);
    return () => observer.disconnect();
  }, [name]);
  return (
    <span ref={place} className={styles.about}>
      {cut !== name && <span data-spoken className={styles.spoken}>{name}</span>}
      <span aria-hidden={cut !== name || undefined}>{cut}</span>
      <span ref={rest}>{children}</span>
    </span>
  );
}
