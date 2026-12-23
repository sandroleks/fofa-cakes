// Always in sight, at the bottom of the screen or beside the recipe: what the cake costs so far, and what to
// charge for it. Only while the keyboard lies over the page (seen.ts) it is a part of the recipe, with Save,
// and scrolls with it.
import type { CSSProperties, ReactNode } from 'react';
import { eur } from '../../domain/format';
import { Amount } from '../../ui/Amount';
import { useTyping } from '../../ui/typing';
import styles from './Totals.module.css';

export function Totals({ ingredients, suggested, aside, message, save }: {
  ingredients: number;
  /** Null while it can't be known. */
  suggested: number | null;
  /** Under the costs, beside the recipe. */
  aside: boolean;
  /** Something went wrong with saving, or keeping. */
  message?: string;
  /** The Save of the bar at the top, once more: only while the keyboard lies over the page, and that bar has scrolled away. */
  save?: ReactNode;
}) {
  const typing = useTyping();
  return (
    <section className={aside ? `${styles.bar} ${styles.aside}` : styles.bar} aria-label="So far" data-totals={!aside || undefined} data-typing={(typing && !aside) || undefined}
      // Quiet until there is an answer.
      data-known={suggested !== null || undefined}>
      {/* Always there, so that screen readers notice what appears inside. */}
      <div aria-live="assertive">{message && <p role="alert" className={styles.message}>{message}</p>}</div>
      <dl className={styles.amounts}
        // Very large amounts get smaller letters rather than run into each other.
        style={{ '--letters': Math.max(eur(ingredients).length, eur(suggested ?? 0).length) } as CSSProperties}>
        <div className={suggested === null ? undefined : styles.part}>
          <dt data-short="So far"><span>Ingredients so far</span></dt>
          <dd><Amount value={ingredients} /></dd>
        </div>
        {suggested !== null && (
          <div className={styles.suggested}>
            <dt>Suggested price</dt>
            <dd><Amount value={suggested} /></dd>
          </div>
        )}
      </dl>
      {save && <div className={styles.save}>{save}</div>}
    </section>
  );
}
