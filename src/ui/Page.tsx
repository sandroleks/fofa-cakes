import { ChevronLeft, SlidersHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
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
  return (
    <>
      <header className={[styles.header, pink && styles.pink, back && styles.sub].filter(Boolean).join(' ')}>
        <div className={styles.column}>
          {main && <Brand />}
          {back && (
            <div className={styles.top}>
              <Back href={back} />
              {actions}
            </div>
          )}
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{title}</h1>
            {!back && actions}
          </div>
        </div>
      </header>
      <main className={`${styles.column} ${styles.content}`}>{children}</main>
    </>
  );
}

function Brand() {
  const [, navigate] = useLocation();
  return (
    <div className={styles.brand}>
      <span>Fofa</span>
      <IconButton label="Settings" icon={SlidersHorizontal} onClick={() => navigate('/settings')} />
    </div>
  );
}

function Back({ href }: { href: string }) {
  const back = useBack(href);
  return <IconButton className={styles.back} label="Back" icon={ChevronLeft} onClick={back} />;
}
