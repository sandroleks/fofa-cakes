import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useReducer, useState,
  type ReactNode,
} from 'react';
import styles from './Toast.module.css';

export interface ToastOptions {
  text: string;
  /** Adds an Undo button. It reports its own failures. */
  undo?: () => void | Promise<void>;
  tone?: 'plain' | 'problem';
}

interface Item extends ToastOptions {
  id: number;
  /** Time still to show, in ms. */
  left: number;
}

/** The toast on screen, and those waiting for it to end. */
interface Queue {
  shown: Item | null;
  undo: Item | null;
  plain: Item | null;
}

const kind = (item: Item) => (item.tone === 'problem' ? 'problem' : item.undo ? 'undo' : 'plain');

type Change = { add: Item } | { done: number };

function change(queue: Queue, action: Change): Queue {
  if ('done' in action) {
    if (queue.shown?.id !== action.done) return queue;
    return queue.undo
      ? { shown: queue.undo, undo: null, plain: queue.plain }
      : { shown: queue.plain, undo: null, plain: null };
  }
  const item = action.add;
  const { shown } = queue;
  switch (kind(item)) {
    // At once; a running Undo comes back afterwards.
    case 'problem':
      return { ...queue, shown: item, undo: shown && kind(shown) === 'undo' ? shown : queue.undo };
    // The newest thing she did is the one to undo.
    case 'undo':
      return { ...queue, shown: item, undo: null };
    // Waits rather than take the place of an Undo or a problem.
    case 'plain':
      return shown && kind(shown) !== 'plain' ? { ...queue, plain: item } : { ...queue, shown: item };
  }
}

type Show = (options: ToastOptions) => void;

interface Places {
  /** The topmost open sheet, or null. The toast shows there. */
  top: string | null;
  add: (place: string) => () => void;
  view: ReactNode;
  problem: boolean;
}

const ShowContext = createContext<Show | null>(null);
const PlacesContext = createContext<Places | null>(null);
let count = 0;

/** `const toast = useToast(); toast({ text: 'Price saved', undo })` */
export function useToast(): Show {
  const show = useContext(ShowContext);
  if (!show) throw new Error('useToast needs a ToastProvider around it');
  return show;
}

/** Shows one toast at a time, above the navigation or over the open sheet. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [queue, dispatch] = useReducer(change, { shown: null, undo: null, plain: null });
  const [sheets, setSheets] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const top = sheets.at(-1) ?? null;
  const item = queue.shown;
  const paused = focused || touched;

  const show = useCallback<Show>((options) => {
    count += 1;
    dispatch({ add: { ...options, id: count, left: options.undo ? 10_000 : 6_000 } });
  }, []);
  const add = useCallback((place: string) => {
    setSheets((now) => [...now, place]);
    return () => setSheets((now) => now.filter((other) => other !== place));
  }, []);

  // A toast that moved or changed is no longer the one she was holding.
  useLayoutEffect(() => {
    setFocused(false);
    setTouched(false);
  }, [item?.id, top]);

  // The clock is kept here, so the time left survives a move into a sheet.
  useEffect(() => {
    if (!item || paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => dispatch({ done: item.id }), item.left);
    return () => {
      window.clearTimeout(timer);
      item.left = Math.max(0, item.left - (Date.now() - started));
    };
  }, [item, paused]);

  const release = () => setTouched(false);
  const view = item && (
    <div
      key={item.id}
      className={item.tone === 'problem' ? `${styles.toast} ${styles.problem}` : styles.toast}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPointerDown={() => setTouched(true)}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
    >
      <span className={styles.text}>{item.text}</span>
      {item.undo && (
        <button type="button" className={styles.undo}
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
        {children}
        <Regions here={top === null} />
      </PlacesContext>
    </ShowContext>
  );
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
    <div className={inSheet ? `${styles.place} ${styles.inSheet}` : styles.place}>
      <div role="status">{here && !problem && view}</div>
      <div aria-live="assertive">{here && problem && <div role="alert">{view}</div>}</div>
    </div>
  );
}
