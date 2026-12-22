import type { ReactNode } from 'react';
import styles from './ActionBar.module.css';
import { useTyping } from './typing';

/**
 * A page's main buttons: one or two, with `full`. On phones they stay at the bottom of the
 * screen, side by side, in the place of the navigation, and make room for the keyboard.
 *
 * On a computer they stay at the top right, beside the page's icon button if it has one
 * (`beside`), where no message lies over them; with `bottom` they stay at the bottom there
 * too, as fits a long form. Then messages come above them.
 */
export function ActionBar({ children, beside, bottom }: { children: ReactNode; beside?: boolean; bottom?: boolean }) {
  const typing = useTyping();
  return (
    <>
      {bottom && <div className={styles.room} />}
      <div className={bottom ? `${styles.bar} ${styles.bottom}` : styles.bar} data-actions={bottom ? 'bottom' : ''} data-away={typing || undefined}>
        <div className={beside ? `${styles.buttons} ${styles.beside}` : styles.buttons}>{children}</div>
      </div>
    </>
  );
}
