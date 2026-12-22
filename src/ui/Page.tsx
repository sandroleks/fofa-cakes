// A screen's header and content.
//
// `actions` are drawn twice while the slim bar is up (once hidden in the header,
// to keep their room, and once in the bar), and move from one place to the other
// as she scrolls. So keep them free of state and ids: plain buttons and links
// whose state lives in the screen.
import { ChevronLeft, SlidersHorizontal } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'wouter';
import { IconButton } from './Button';
import { useBack } from './history';
import styles from './Page.module.css';

export interface PageProps {
  title: string;
  /** Adds a back button and the smaller title. Where it goes if this screen was opened directly. */
  back?: string;
  /** Beside the title, or at the top right when there is a back button. */
  actions?: ReactNode;
  /** A pink header. Without it the header is white. */
  pink?: boolean;
  /** One of Cakes, Pantry and Menu: shows the app's name and the Settings button. */
  main?: boolean;
  children?: ReactNode;
}

export function Page({ title, back, actions, pink, main, children }: PageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const hasBar = Boolean(back || main);
  const inHeader = useRef<HTMLDivElement>(null);
  const inBar = useRef<HTMLDivElement>(null);
  /** The focused action, while the actions change places. */
  const focused = useRef<string | null>(null);
  const away = useScrolledAway(heading, () => {
    // Still the old drawing: note which action has the focus. A back page's never
    // move, and neither does Settings, which is not among them.
    const action = back ? undefined : [inHeader, inBar]
      .flatMap((place) => focusables(place.current))
      .find((element) => element === document.activeElement);
    focused.current = action ? identity(action) : null;
  });
  const collapsed = away && hasBar;
  useLayoutEffect(() => {
    if (focused.current === null) return;
    focusables((collapsed ? inBar : inHeader).current)
      .find((element) => identity(element) === focused.current)
      ?.focus({ preventScroll: true });
    focused.current = null;
  }, [collapsed]);
  const tone = [pink && styles.pink, back && styles.sub].filter(Boolean).join(' ');

  return (
    <>
      {/* The top row stays. Once the big title has scrolled away it shows a small one. */}
      {hasBar && (
        <div className={`${styles.bar} ${tone}`} data-bar data-collapsed={collapsed || undefined}>
          <div className={`${styles.column} ${styles.row}`}>
            {back && <Back href={back} />}
            {collapsed
              ? <span className={styles.small} aria-hidden="true">{title}</span>
              : <span className={styles.brand}>{main && 'Fofa'}</span>}
            <div className={styles.actions}>
              <div ref={inBar} className={styles.own}>{(back || collapsed) && actions}</div>
              {main && <Settings />}
            </div>
          </div>
        </div>
      )}
      <header className={`${styles.header} ${tone} ${hasBar ? styles.below : ''}`}>
        <div className={`${styles.column} ${styles.titleRow}`}>
          <h1 ref={heading} className={styles.title}>{title}</h1>
          {/* Keeps its room while the bar has the buttons, so nothing moves. */}
          {!back && actions && (
            <div ref={inHeader} className={collapsed ? styles.away : styles.actions}>{actions}</div>
          )}
        </div>
      </header>
      <main className={`${styles.column} ${styles.content}`}>{children}</main>
    </>
  );
}

const focusables = (place: HTMLElement | null) =>
  Array.from(place?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]') ?? []);

/** What tells an action apart from the others, in either of its two drawings. */
const identity = (element: HTMLElement) =>
  [element.tagName, element.getAttribute('href'), element.getAttribute('aria-label') ?? element.textContent].join(' ');

/** True once the element has gone up under the top bar. `beforeChange` runs before that is drawn. */
function useScrolledAway(element: RefObject<HTMLElement | null>, beforeChange: () => void): boolean {
  const [away, setAway] = useState(false);
  const before = useRef(beforeChange);
  useEffect(() => { before.current = beforeChange; });
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        before.current();
        setAway(!entry!.isIntersecting && entry!.boundingClientRect.top < 58);
      },
      { rootMargin: '-58px 0px 0px 0px' },
    );
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, [element]);
  return away;
}

function Settings() {
  const [, navigate] = useLocation();
  return <IconButton label="Settings" icon={SlidersHorizontal} onClick={() => navigate('/settings')} />;
}

function Back({ href }: { href: string }) {
  const back = useBack(href);
  return <IconButton label="Back" icon={ChevronLeft} onClick={back} />;
}
