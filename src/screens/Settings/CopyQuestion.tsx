import { useEffect, useRef } from 'react';
import { Button } from '../../ui/Button';
import { MAY_MISS, type CopyStep } from './copies';
import styles from './CopyQuestion.module.css';

/** Where she asked for a copy: whether there is one now. Only she can see her files. */
export function CopyQuestion({ step, onAnswer }: { step: CopyStep | null; onAnswer: (isThere: boolean) => void }) {
  const place = useRef<HTMLDivElement>(null);
  const asks = step?.kind === 'asking';
  // At the end of a page it would open under the navigation.
  useEffect(() => { if (asks) place.current?.scrollIntoView({ block: 'nearest' }); }, [asks]);
  return (
    // Always there, so that screen readers notice what appears inside.
    <div ref={place} aria-live="polite">
      {step?.kind === 'asking' && (
        <div className={styles.question}>
          <p>
            {step.how === 'shared' ? 'Did the copy arrive?' : `Is ${step.name} in your downloads?`}
            {step.mayMiss && <span className={styles.quiet}> {MAY_MISS}</span>}
          </p>
          <div>
            <Button kind="outline" onClick={() => onAnswer(true)}>Yes, it’s there</Button>
            <Button kind="quiet" onClick={() => onAnswer(false)}>{step.how === 'shared' ? 'Not yet' : 'No'}</Button>
          </div>
          {step.later && <p className={styles.quiet}>The question stays here until tomorrow.</p>}
        </div>
      )}
      {step?.kind === 'making' && <p data-working className={`${styles.question} ${styles.making}`}>Making your copy…</p>}
      {step?.kind === 'not there' && <p className={styles.question}>Then there is no copy yet. Try again.</p>}
      {step?.kind === 'not right' && (
        <p role="alert" className={`${styles.question} ${styles.problem}`}>
          Fofa couldn’t check this copy, so it wasn’t saved. Try again, and tell us if it happens twice.
        </p>
      )}
    </div>
  );
}
