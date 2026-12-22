import { useEffect, useRef } from 'react';
import { Button } from '../../ui/Button';
import { momentText, type CopyStep } from './copies';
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
            {step.asOf && <span className={styles.age}> It’s as of {momentText(step.asOf)}.</span>}
          </p>
          <div>
            <Button kind="outline" onClick={() => onAnswer(true)}>Yes, it’s there</Button>
            <Button kind="quiet" onClick={() => onAnswer(false)}>{step.how === 'shared' ? 'Not yet' : 'No'}</Button>
          </div>
        </div>
      )}
      {step?.kind === 'making' && <p className={`${styles.question} ${styles.making}`}>Making your copy…</p>}
      {step?.kind === 'later' && <p className={styles.question}>Fofa asks again later.</p>}
      {step?.kind === 'not there' && <p className={styles.question}>Then there is no copy yet. Try again.</p>}
      {step?.kind === 'not right' && (
        <p role="alert" className={`${styles.question} ${styles.problem}`}>
          Fofa couldn’t check this copy, so it wasn’t saved. Try again, and tell us if it happens twice.
        </p>
      )}
    </div>
  );
}
