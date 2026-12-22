// At the bottom, always in sight: what the cake costs so far, and what to charge for it.
import { Amount } from '../../ui/Amount';
import { useTyping } from '../../ui/typing';
import styles from './Totals.module.css';

export function Totals({ ingredients, suggested, message }: {
  ingredients: number;
  /** Null while it can't be known. */
  suggested: number | null;
  /** Something went wrong with saving, or keeping. */
  message?: string;
}) {
  const typing = useTyping();
  return (
    <>
      <div className={styles.room} />
      <section className={styles.bar} aria-label="So far" data-totals data-typing={typing || undefined}>
        {/* Always there, so that screen readers notice what appears inside. */}
        <div aria-live="assertive">{message && <p role="alert" className={styles.message}>{message}</p>}</div>
        <dl className={styles.amounts}>
          <div>
            <dt>Ingredients so far</dt>
            <dd><Amount value={ingredients} /></dd>
          </div>
          {suggested !== null && (
            <div className={styles.suggested}>
              <dt>Suggested price</dt>
              <dd><Amount value={suggested} /></dd>
            </div>
          )}
        </dl>
      </section>
    </>
  );
}
