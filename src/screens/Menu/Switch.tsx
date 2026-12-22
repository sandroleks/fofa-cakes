import { Check } from 'lucide-react';
import styles from './Switch.module.css';

/** On or off, at once. The tick and the place of the knob say it without the colour. */
export function Switch({ label, on, disabled, onChange }: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      className={styles.switch} onClick={() => onChange(!on)}>
      <span className={styles.track}>
        <span className={styles.knob}>{on && <Check aria-hidden size={18} strokeWidth={3} />}</span>
      </span>
    </button>
  );
}
