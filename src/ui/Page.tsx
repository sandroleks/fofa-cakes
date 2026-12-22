import { ChevronLeft, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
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
  const collapsed = useScrolledAway(heading) && hasBar;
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
              {(back || collapsed) && actions}
              {main && <Settings />}
            </div>
          </div>
        </div>
      )}
      <header className={`${styles.header} ${tone} ${hasBar ? styles.below : ''}`}>
        <div className={`${styles.column} ${styles.titleRow}`}>
          <h1 ref={heading} className={styles.title}>{title}</h1>
          {/* Keeps its room while the bar has the buttons, so nothing moves. */}
          {!back && actions && <div className={collapsed ? styles.away : styles.actions}>{actions}</div>}
        </div>
      </header>
      <main className={`${styles.column} ${styles.content}`}>{children}</main>
    </>
  );
}

/** True once the element has gone up under the top bar. */
function useScrolledAway(element: RefObject<HTMLElement | null>): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setAway(!entry!.isIntersecting && entry!.boundingClientRect.top < 58),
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
