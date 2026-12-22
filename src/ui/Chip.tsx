import { useEffect, useRef, type ButtonHTMLAttributes } from 'react';
import styles from './Chip.module.css';

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** In use: dark, and screen readers say so. */
  selected: boolean;
}

/** A small rounded choice, such as a filter or a price. */
export function Chip({ selected, type = 'button', className, ...rest }: ChipProps) {
  return <button {...rest} type={type} aria-pressed={selected} className={[styles.chip, className].filter(Boolean).join(' ')} />;
}

export interface FilterRowProps<T extends string> {
  /** What is chosen here, for screen readers. */
  label: string;
  options: readonly { value: T; text: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** One of several filters. The row runs from edge to edge of the screen, and scrolls when it is too long. */
export function FilterRow<T extends string>({ label, options, value, onChange }: FilterRowProps<T>) {
  const row = useRef<HTMLDivElement>(null);
  // The one in use is never out of sight, also when she comes back to the screen.
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!row.current || !chosen) return;
    const { left, right } = chosen.getBoundingClientRect();
    const edge = row.current.getBoundingClientRect();
    if (left < edge.left + 20) row.current.scrollBy({ left: left - edge.left - 20 });
    else if (right > edge.right - 20) row.current.scrollBy({ left: right - edge.right + 20 });
  }, [value]);
  return (
    <div ref={row} role="group" aria-label={label} className={styles.row}>
      {options.map((option) => (
        <Chip key={option.value} selected={option.value === value} onClick={() => onChange(option.value)}>{option.text}</Chip>
      ))}
    </div>
  );
}
