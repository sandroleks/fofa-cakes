import type { ReactNode } from 'react';
import styles from './ActionBar.module.css';
import { useTyping } from './typing';

/**
 * A page's main buttons: one or two, with `full`. On phones they stay at the bottom of the
 * screen, side by side, in the place of the navigation, and make room for the keyboard.
 *
 * On a computer they stand under the page's content, and at the bottom of a window that is too low for
 * all of it. With `bottom` they always stay at the bottom, as fits a long form. Then messages come
 * above them.
 */
export function ActionBar({ children, bottom }: { children: ReactNode; bottom?: boolean }) {
  const typing = useTyping();
  return (
    <>
      {bottom && <div className={styles.room} />}
      <div className={bottom ? `${styles.bar} ${styles.bottom}` : styles.bar} data-actions={bottom ? 'bottom' : ''} data-away={typing || undefined}>
        <div className={styles.buttons}>{children}</div>
      </div>
    </>
  );
}
