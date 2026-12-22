// One line of the app's own in the top bar, beside the back button, on pages whose content
// may not be covered: a CoverPage, and a Page with Cancel. The bar offers the place, and
// the shell puts the line there.
import { ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import styles from './TopLine.module.css';

let places: readonly HTMLElement[] = [];
const listeners = new Set<() => void>();
const change = (next: readonly HTMLElement[]) => {
  places = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** For a bar: the place for the line. It takes the title's room while there is one. */
export function TopLinePlace() {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = place.current!;
    change([...places, element]);
    return () => change(places.filter((other) => other !== element));
  }, []);
  return <div ref={place} className={styles.place} />;
}

/** The place on this page. Null when its bar has none: then notices belong at the bottom. */
export const useTopLinePlace = (): HTMLElement | null => useSyncExternalStore(subscribe, () => places.at(-1) ?? null);

/** `urgent`: in the warning colour, and announced at once. A tap says more. */
export function TopLine({ place, text, urgent, onClick }: {
  place: HTMLElement;
  text: string;
  urgent?: boolean;
  onClick: () => void;
}) {
  return createPortal(
    <div role={urgent ? 'alert' : 'status'} className={styles.wrap}>
      <button type="button" data-line onClick={onClick} className={urgent ? `${styles.line} ${styles.urgent}` : styles.line}>
        <span>{text}</span>
        <ChevronRight aria-hidden size={18} strokeWidth={2.2} />
      </button>
    </div>,
    place,
  );
}
