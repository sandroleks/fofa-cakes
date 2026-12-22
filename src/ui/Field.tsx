import { useId, type ReactNode } from 'react';
import styles from './Field.module.css';

export interface FieldProps {
  label: ReactNode;
  /** Only screen readers get the label, as in a table whose columns have headings. */
  hideLabel?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  /** Draws the control. Give it this id, and aria-describedby. */
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

/** A label, the control, then the hint and the error. */
export function Field({ label, hideLabel, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={error ? `${styles.field} ${styles.invalid}` : styles.field}>
      <label className={hideLabel ? styles.unseen : styles.label} htmlFor={id}>{label}</label>
      {children(id, describedBy)}
      {hint && <p id={hintId} className={styles.hint}>{hint}</p>}
      {error && <p id={errorId} className={styles.error}>{error}</p>}
    </div>
  );
}
