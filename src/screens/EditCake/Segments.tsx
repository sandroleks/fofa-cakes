// One of two or three, always all in sight: the type of a cake, and g or kg inside an amount. It takes
// no class: whoever places it does so with an element around it, and no rule competes with its own.
import type { CSSProperties } from 'react';
import styles from './Segments.module.css';

export function Segments<T extends string>({ label, options, value, onChange }: {
  /** What is chosen here, for screen readers. */
  label: string;
  options: readonly { value: T; text: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className={styles.track}>
      <span className={styles.thumb} aria-hidden="true"
        style={{ '--of': options.length, '--at': options.findIndex((option) => option.value === value) } as CSSProperties} />
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value}
          // The field she is in keeps the focus, and the keyboard stays.
          onMouseDown={(event) => event.preventDefault()} onClick={() => onChange(option.value)}>
          {option.text}
        </button>
      ))}
    </div>
  );
}
