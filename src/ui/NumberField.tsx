// A number she types, with a comma or a dot.
//
// The field is not a plain controlled input: what she typed stays on screen while
// `value` only echoes it (also late), and is replaced when `value` changes to
// anything else. To put the field back when `value` may not change (it is null
// already and the text is wrong), change `resetKey`.
//
// With `format="price"` it shows 65 as "65,00" once she has left it, and reads
// "1.200" as 1200. Amounts in a recipe keep the plain format.
//
// She has left the field (`onBlur`) also when she puts the phone's keyboard away, but not
// when she only goes to another app: then she finds everything as it was.
import {
  useEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type Key, type ReactNode, type Ref, type RefObject,
} from 'react';
import { inputText, parseNumber, parsePrice, priceText } from '../domain/format';
import { Field } from './Field';
import styles from './NumberField.module.css';
import { toTop } from './seen';
import { isOver, whenKeyboardGoes } from './typing';

interface Typing {
  seen: number | null;
  typed: string | null;
  sent: { value: number | null; valid: boolean }[];
}

const FORMATS = {
  number: { read: parseNumber, write: inputText },
  price: { read: parsePrice, write: (value: number | null) => (value === null ? '' : priceText(value)) },
};

/**
 * Scrolls the field, and what belongs in sight with it, back into view when the keyboard shrinks
 * the screen. Returns the function that stops it.
 */
function keepInSight(field: HTMLInputElement, together: HTMLElement | null): () => void {
  const screen = window.visualViewport;
  if (!screen) return () => {};
  const reveal = () => {
    if (!together) {
      field.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (isOver()) {
      // Always to the same place: at the top, with its label, where both fit.
      toTop(field.labels?.[0] ?? field.parentElement!);
      return;
    }
    const top = (document.querySelector('[data-bar]')?.getBoundingClientRect().bottom ?? 0) + 6;
    const above = field.parentElement!.getBoundingClientRect().top - top;
    const below = together.getBoundingClientRect().bottom + 8 - screen.height;
    // Down until both fit, but never so far that the field itself goes; or up to the field.
    if (below > 0) window.scrollBy(0, Math.min(below, above));
    else if (above < 0) window.scrollBy(0, above);
  };
  // Again once the page has drawn itself for the smaller screen.
  const onResize = () => {
    // Where the keyboard lies over the page the news of it can come at any time, also while she scrolls.
    if (isOver()) return;
    reveal();
    requestAnimationFrame(() => { if (document.activeElement === field) reveal(); });
  };
  screen.addEventListener('resize', onResize);
  // There it is done at once, and once.
  requestAnimationFrame(() => { if (together && isOver() && document.activeElement === field) reveal(); });
  return () => screen.removeEventListener('resize', onResize);
}

export interface NumberFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode' | 'id'> {
  label: ReactNode;
  /** Only screen readers get the label. */
  hideLabel?: boolean;
  value: number | null;
  /** `price`: euros and cents. */
  format?: keyof typeof FORMATS;
  /** How to read what she types, when that depends on something else, such as the unit beside it. */
  read?: (text: string) => number | null;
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
  /** While the keyboard is open this stays in sight too, such as the result of what she types. */
  together?: RefObject<HTMLElement | null>;
  ref?: Ref<HTMLInputElement>;
}

export function NumberField({
  label, hideLabel, value, format = 'number', read: readText, onChange, onEnter, resetKey, unit, hint, error, big, together, className, ...input
}: NumberFieldProps) {
  const { write } = FORMATS[format];
  const read = readText ?? FORMATS[format].read;
  const isNumberOrEmpty = (text: string) => read(text) !== null || text.trim() === '';
  const focusing = useRef(false);
  /** Stops what goes on while she is in the field. */
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  // What she typed stays on screen until the value is changed from outside.
  // `sent` holds what was reported and may still come back as `value`.
  const [focused, setFocused] = useState(false);
  const [state, setState] = useState<Typing>({ seen: value, typed: null, sent: [] });
  const [reset, setReset] = useState(resetKey);
  if (!Object.is(reset, resetKey)) {
    setReset(resetKey);
    setState({ seen: value, typed: null, sent: [] });
  } else if (!Object.is(state.seen, value)) {
    const back = state.sent.findIndex((sent) => Object.is(sent.value, value));
    const same = state.typed !== null && isNumberOrEmpty(state.typed) && Object.is(read(state.typed), value);
    setState(back >= 0 || same
      ? { seen: value, typed: state.typed, sent: state.sent.slice(back + 1) }
      : { seen: value, typed: null, sent: [] });
  }

  const change = (text: string) => {
    const number = read(text);
    const valid = isNumberOrEmpty(text);
    setState({ seen: value, typed: text, sent: [...state.sent, { value: number, valid }] });
    onChange(number, valid);
  };

  // A price she has typed is written out once she leaves it. What is wrong stays as it is.
  const settled = format === 'price' && !focused && !error && state.typed !== null && isNumberOrEmpty(state.typed);
  const text = settled ? write(value) : state.typed ?? write(value);
  // Very long numbers get smaller letters rather than being cut.
  const letters = big ? { '--letters': Math.max(text.length, 5) } as CSSProperties : undefined;

  return (
    <Field label={label} hideLabel={hideLabel} hint={hint} error={error}>
      {(id, describedBy) => (
        // A tap beside the number, on the € for example, opens the field as well.
        <div style={letters} data-field
          onClick={({ target, currentTarget }) => { if (!(target instanceof HTMLInputElement)) currentTarget.querySelector('input')?.focus(); }}
          className={[styles.box, big && styles.big, error && styles.invalid, input.readOnly && styles.readOnly].filter(Boolean).join(' ')}>
          <input
            {...input}
            id={id}
            className={[styles.input, className].filter(Boolean).join(' ')}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            aria-invalid={error ? true : undefined}
            aria-describedby={[unit && `${id}-unit`, describedBy].filter(Boolean).join(' ') || undefined}
            onChange={(event) => change(event.target.value)}
            onFocus={(event) => {
              // Back from another app: she goes on where she was.
              if (stop.current) return;
              focusing.current = true;
              setFocused(true);
              if (settled) setState((now) => ({ ...now, typed: null }));
              event.target.select();
              const field = event.target;
              const unwatch = [keepInSight(field, together?.current ?? null), whenKeyboardGoes(field, () => field.blur())];
              stop.current = () => unwatch.forEach((end) => end());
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
              // Going to another app: it stays the active element.
              if (document.activeElement === event.target) return;
              stop.current?.();
              stop.current = null;
              setFocused(false);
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
