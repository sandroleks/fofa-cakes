import { ChevronDown } from 'lucide-react';
import type { Ref } from 'react';
import styles from './UnitPicker.module.css';

export interface UnitPickerProps<T extends string> {
  /** For screen readers: "Unit". Also shown while nothing is chosen. */
  label: string;
  /** `short` is shown in the field, `text` in the phone's list. */
  options: readonly { value: T; text: string; short?: string }[];
  value: T | null;
  onChange: (value: T) => void;
  /** Nothing is chosen, and it is needed now: it turns dark. */
  ask?: boolean;
  disabled?: boolean;
  /** The id of a text that says more. */
  describedBy?: string;
  ref?: Ref<HTMLSelectElement>;
}

/**
 * A small choice at the end of a field, such as the unit of an amount. It opens the phone's own
 * list. Give the field and the picker a parent with `position: relative`.
 */
export function UnitPicker<T extends string>({
  label, options, value, onChange, ask, disabled, describedBy, ref,
}: UnitPickerProps<T>) {
  const chosen = options.find((option) => option.value === value);
  return (
    <span className={[styles.picker, ask && styles.ask, !chosen && styles.none].filter(Boolean).join(' ')}>
      <select
        ref={ref} aria-label={label} aria-describedby={describedBy} aria-invalid={ask || undefined} disabled={disabled}
        value={value ?? ''} onChange={(event) => onChange(event.target.value as T)}
      >
        {!chosen && <option value="" disabled hidden>{label}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}
      </select>
      <span className={styles.shown} aria-hidden="true">
        {chosen ? chosen.short ?? chosen.text : label}
        <ChevronDown size={16} strokeWidth={2.4} />
      </span>
    </span>
  );
}
