// A number she types, with a comma or a dot.
//
// The field is not a plain controlled input: what she typed stays on screen while
// `value` only echoes it (also late), and is replaced when `value` changes to
// anything else. To put the field back when `value` may not change (it is null
// already and the text is wrong), change `resetKey`.
import { useRef, useState, type InputHTMLAttributes, type Key, type ReactNode, type Ref } from 'react';
import { inputText, parseNumber } from '../domain/format';
import { Field } from './Field';
import styles from './NumberField.module.css';

interface Typing {
  seen: number | null;
  typed: string | null;
  sent: { value: number | null; valid: boolean }[];
}

/** Scrolls the field back into view when the keyboard shrinks the screen. */
function keepInSight(field: HTMLInputElement) {
  const screen = window.visualViewport;
  if (!screen) return;
  const reveal = () => field.scrollIntoView({ block: 'nearest' });
  screen.addEventListener('resize', reveal);
  field.addEventListener('blur', () => screen.removeEventListener('resize', reveal), { once: true });
}

const isNumberOrEmpty = (text: string) => parseNumber(text) !== null || text.trim() === '';

export interface NumberFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode' | 'id'> {
  label: ReactNode;
  value: number | null;
  /** Text that isn't a number gives (null, false). An empty field gives (null, true). */
  onChange: (value: number | null, valid: boolean) => void;
  unit?: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Enter, or the keyboard's "next" or "done" key: name it with `enterKeyHint`. */
  onEnter?: () => void;
  /** Change it to show `value` again, dropping whatever she typed. */
  resetKey?: Key;
  /** The large price field. */
  big?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function NumberField({
  label, value, onChange, onEnter, resetKey, unit, hint, error, big, className, ...input
}: NumberFieldProps) {
  const focusing = useRef(false);
  // What she typed stays on screen until the value is changed from outside.
  // `sent` holds what was reported and may still come back as `value`.
  const [state, setState] = useState<Typing>({ seen: value, typed: null, sent: [] });
  const [reset, setReset] = useState(resetKey);
  if (!Object.is(reset, resetKey)) {
    setReset(resetKey);
    setState({ seen: value, typed: null, sent: [] });
  } else if (!Object.is(state.seen, value)) {
    const back = state.sent.findIndex((sent) => Object.is(sent.value, value));
    const same = state.typed !== null && isNumberOrEmpty(state.typed) && Object.is(parseNumber(state.typed), value);
    setState(back >= 0 || same
      ? { seen: value, typed: state.typed, sent: state.sent.slice(back + 1) }
      : { seen: value, typed: null, sent: [] });
  }

  const change = (text: string) => {
    const number = parseNumber(text);
    const valid = isNumberOrEmpty(text);
    setState({ seen: value, typed: text, sent: [...state.sent, { value: number, valid }] });
    onChange(number, valid);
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
            onFocus={(event) => {
              focusing.current = true;
              event.target.select();
              keepInSight(event.target);
              input.onFocus?.(event);
            }}
            // Lifting the finger would otherwise undo the selection.
            onMouseUp={(event) => {
              if (focusing.current) event.preventDefault();
              focusing.current = false;
              input.onMouseUp?.(event);
            }}
            onKeyDown={(event) => {
              input.onKeyDown?.(event);
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) onEnter?.();
            }}
            onBlur={(event) => {
              // Once she has left, an empty value from outside is meant, not an echo of wrong text.
              setState((now) => ({ ...now, sent: now.sent.filter((sent) => sent.valid) }));
              input.onBlur?.(event);
            }}
          />
          {unit && <span id={`${id}-unit`} className={styles.unit}>{unit}</span>}
        </div>
      )}
    </Field>
  );
}
