// A screen's header and content. A page about one thing, with a picture, is a CoverPage.
//
// `actions` are drawn twice while the slim bar is up (once hidden in the header,
// to keep their room, and once in the bar), and move from one place to the other
// as she scrolls. So keep them free of state and ids: plain buttons and links
// whose state lives in the screen.
import { ChevronLeft, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'wouter';
import { IconButton } from './Button';
import { useBack } from './history';
import styles from './Page.module.css';
import { TopLinePlace } from './TopLine';

export interface PageProps {
  title: string;
  /** Adds a back button and the smaller title. Where it goes if this screen was opened directly. */
  back?: string;
  /**
   * The same with an X called Cancel, for a screen that changes something and has its own Save.
   * Messages and the app's notices then show in the bar, never over what she fills in.
   */
  cancel?: string;
  /** She pressed Cancel. It runs first, and then she goes back. Not for the phone's own back. */
  onCancel?: () => void;
  /** Beside the title, or at the top right when there is a back button. */
  actions?: ReactNode;
  /** A pink header. Without it the header is white. */
  pink?: boolean;
  /** One of Cakes, Pantry and Menu: shows the app's name and the Settings button. */
  main?: boolean;
  /** In the header under the title, such as a search field. */
  tools?: ReactNode;
  /**
   * One row that lies half over the header's lower edge, from edge to edge of the screen: a
   * FilterRow. With `true` the first card of the content lies over it instead.
   */
  edge?: ReactNode;
  /** A page of cards: wider on a computer. */
  wide?: boolean;
  /** It stands beside another page, and that is the one she looks at. */
  aside?: boolean;
  children?: ReactNode;
}

export function Page({ title, back: arrow, cancel, onCancel, actions, pink, main, tools, edge, wide, aside, children }: PageProps) {
  const back = arrow ?? cancel;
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
  useBeside(cancel !== undefined && Boolean(actions), inBar);
  const tone = [pink && styles.pink, back && styles.sub, wide && styles.wide].filter(Boolean).join(' ');

  return (
    <>
      {/* The top row stays. Once the big title has scrolled away it shows a small one. */}
      {hasBar && (
        <div className={`${styles.bar} ${tone}`} data-bar data-head data-collapsed={collapsed || undefined}
          data-cover={cancel === undefined ? undefined : actions ? 'beside' : ''} data-width={wide ? 'wide' : 'column'}>
          <div className={`${styles.column} ${styles.row}`}>
            {back && <Back href={back} cancel={cancel !== undefined} onPress={onCancel} />}
            {cancel !== undefined && <TopLinePlace />}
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
      <header data-head className={[styles.header, tone, hasBar && styles.below, edge && styles.edged].filter(Boolean).join(' ')}>
        <div className={`${styles.column} ${styles.titleRow}`}>
          <h1 ref={heading} className={styles.title} aria-level={aside ? 2 : undefined}>{title}</h1>
          {/* Keeps its room while the bar has the buttons, so nothing moves. */}
          {!back && actions && (
            <div ref={inHeader} className={collapsed ? styles.away : styles.actions}>{actions}</div>
          )}
        </div>
        {tools && <div className={`${styles.column} ${styles.tools}`}>{tools}</div>}
      </header>
      {/* The same element either way: with another one, everything in it would begin anew. */}
      <main className={wide ? styles.wide : undefined} {...(aside && { role: 'region', 'aria-label': title })}>
        {edge && edge !== true && <div className={`${styles.column} ${styles.edge}`}>{edge}</div>}
        <div className={[styles.column, styles.content, edge === true && styles.over].filter(Boolean).join(' ')}>{children}</div>
      </main>
      <div data-foot />
    </>
  );
}

/** Tells the messages in the bar how much room the buttons there need. */
function useBeside(on: boolean, buttons: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    // The group itself has no box: what holds it does.
    const place = buttons.current?.parentElement;
    if (!on || !place) return;
    const { style } = document.body;
    const measure = () => style.setProperty('--beside', `${Math.ceil(document.documentElement.clientWidth - place.getBoundingClientRect().left) + 8}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(place);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      style.removeProperty('--beside');
    };
  }, [on, buttons]);
}

const focusables = (place: HTMLElement | null) =>
  Array.from(place?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]') ?? []);

/** What tells an action apart from the others, in either of its two drawings. */
const identity = (element: HTMLElement) =>
  [element.tagName, element.getAttribute('href'), element.getAttribute('aria-label') ?? element.textContent].join(' ');

/**
 * True once the element has gone up under the top bar, or (`atOnce`) as soon as it begins to.
 * `beforeChange` runs before that is drawn.
 */
export function useScrolledAway(
  element: RefObject<HTMLElement | null>, beforeChange: () => void, atOnce = false,
): boolean {
  const [away, setAway] = useState(false);
  const before = useRef(beforeChange);
  useEffect(() => { before.current = beforeChange; });
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        // A busy browser reports several moments in one call, the newest last.
        const now = entries.at(-1)!;
        before.current();
        const hidden = atOnce ? now.intersectionRatio < 1 : !now.isIntersecting;
        setAway(hidden && now.boundingClientRect.top < 58);
      },
      { rootMargin: '-58px 0px 0px 0px', threshold: atOnce ? 1 : 0 },
    );
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, [element, atOnce]);
  return away;
}

function Settings() {
  const [, navigate] = useLocation();
  return <IconButton label="Settings" icon={SlidersHorizontal} onClick={() => navigate('/settings')} />;
}

export function Back({ href, cancel, onPress }: { href: string; cancel?: boolean; onPress?: () => void }) {
  const back = useBack(href);
  return <IconButton data-back label={cancel ? 'Cancel' : 'Back'} icon={cancel ? X : ChevronLeft} onClick={() => { onPress?.(); back(); }} />;
}
