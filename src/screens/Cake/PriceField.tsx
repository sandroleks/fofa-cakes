import { useRef, type Ref } from 'react';
import { Field } from '../../ui/Field';
import styles from './PriceField.module.css';

/** Scrolls the field, and what follows from it, back into view when the keyboard shrinks the screen. */
function keepInSight(field: HTMLInputElement) {
  const screen = window.visualViewport;
  if (!screen) return;
  const reveal = () => field.scrollIntoView({ block: 'nearest' });
  screen.addEventListener('resize', reveal);
  field.addEventListener('blur', () => screen.removeEventListener('resize', reveal), { once: true });
}

/**
 * The big price field. Like the shared NumberField, but its text belongs to the
 * screen: NumberField writes 65 as "65" and 64,90 as "64,9", which isn't how a
 * price is written.
 */
export function PriceField({ label, text, placeholder, error, readOnly, onType, onLeave, ref }: {
  label: string;
  text: string;
  placeholder: string;
  error?: string;
  readOnly: boolean;
  onType: (text: string) => void;
  /** She left the field, or pressed Enter. */
  onLeave: () => void;
  ref?: Ref<HTMLInputElement>;
}) {
  const focusing = useRef(false);
  return (
    <div className={styles.field}>
      <Field label={label} error={error}>
        {(id, describedBy) => (
          <div className={[styles.box, error && styles.wrong, readOnly && styles.readOnly].filter(Boolean).join(' ')}>
            <input
              ref={ref}
              id={id}
              className={styles.input}
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              maxLength={10}
              value={text}
              placeholder={placeholder}
              readOnly={readOnly}
              aria-invalid={error ? true : undefined}
              aria-describedby={[`${id}-unit`, describedBy].filter(Boolean).join(' ')}
              onChange={(event) => onType(event.target.value)}
              onFocus={(event) => {
                focusing.current = true;
                event.target.select();
                keepInSight(event.target);
              }}
              // Lifting the finger would otherwise undo the selection.
              onMouseUp={(event) => {
                if (focusing.current) event.preventDefault();
                focusing.current = false;
              }}
              onKeyDown={(event) => {
                // Leaving also puts the keyboard away.
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
              }}
              onBlur={onLeave}
            />
            <span id={`${id}-unit`} className={styles.unit}>€</span>
          </div>
        )}
      </Field>
    </div>
  );
}
