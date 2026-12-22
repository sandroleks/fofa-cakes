import { useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { inputText, parseNumber } from '../domain/format';
import { Field } from './Field';
import styles from './NumberField.module.css';

export interface NumberFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode' | 'id'> {
  label: ReactNode;
  value: number | null;
  /** Text that isn't a number gives (null, false). An empty field gives (null, true). */
  onChange: (value: number | null, valid: boolean) => void;
  unit?: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** The large price field. */
  big?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function NumberField({ label, value, onChange, unit, hint, error, big, className, ...input }: NumberFieldProps) {
  // What she typed stays on screen until the value is changed from outside.
  const [state, setState] = useState<{ seen: number | null; typed: string | null }>({ seen: value, typed: null });
  if (!Object.is(state.seen, value)) {
    const echo = state.typed !== null && Object.is(parseNumber(state.typed), value);
    setState({ seen: value, typed: echo ? state.typed : null });
  }

  const change = (text: string) => {
    const number = parseNumber(text);
    setState({ seen: value, typed: text });
    onChange(number, number !== null || text.trim() === '');
  };

  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <div className={[styles.box, big && styles.big, error && styles.invalid].filter(Boolean).join(' ')}>
          <input
            {...input}
            id={id}
            className={[styles.input, className].filter(Boolean).join(' ')}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={state.typed ?? inputText(value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={[unit && `${id}-unit`, describedBy].filter(Boolean).join(' ') || undefined}
            onChange={(event) => change(event.target.value)}
          />
          {unit && <span id={`${id}-unit`} className={styles.unit}>{unit}</span>}
        </div>
      )}
    </Field>
  );
}
