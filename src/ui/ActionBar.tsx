import type { ReactNode } from 'react';
import styles from './ActionBar.module.css';
import { useTyping } from './typing';

/**
 * A page's main buttons. On phones they stay at the bottom of the screen, side by side, in the
 * place of the navigation, and make room for the keyboard. On a computer they stay at the top
 * right, where no message can lie over them. For CoverPage; put one or two full-width buttons in it.
 */
export function ActionBar({ children, beside }: {
  children: ReactNode;
  /** On a computer there is an icon button at the top right already: they stand beside it. */
  beside?: boolean;
}) {
  const typing = useTyping();
  return (
    <div className={styles.bar} data-actions data-away={typing || undefined}>
      <div className={beside ? `${styles.buttons} ${styles.beside}` : styles.buttons}>{children}</div>
    </div>
  );
}
