import { Search, X } from 'lucide-react';
import { useRef } from 'react';
import { IconButton } from './Button';
import styles from './SearchField.module.css';

export interface SearchFieldProps {
  /** Shown in the empty field, and its name for screen readers: "Find a cake". */
  label: string;
  value: string;
  onChange: (text: string) => void;
}

/** A search whose results follow each letter. */
export function SearchField({ label, value, onChange }: SearchFieldProps) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.search} data-field>
      <Search aria-hidden size={22} strokeWidth={1.9} />
      <input
        ref={field}
        type="search"
        aria-label={label}
        placeholder={label}
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // The results are there already; this puts the keyboard away.
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
        }}
      />
      {value !== '' && (
        <IconButton label="Clear search" icon={X} onClick={() => { onChange(''); field.current?.focus(); }} />
      )}
    </div>
  );
}
