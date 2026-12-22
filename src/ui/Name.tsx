import { findIn } from '../domain/search';
import styles from './Name.module.css';

/** A name in a list she searches: the parts that match stand out. Without a match, just the name. */
export function Name({ name, query }: { name: string; query: string }) {
  const parts = findIn(name, query);
  if (parts.length === 0) return name;
  return (
    <span className={styles.matched}>
      {parts.map(([start, end], index) => (
        <span key={start}>{name.slice(parts[index - 1]?.[1] ?? 0, start)}<mark>{name.slice(start, end)}</mark></span>
      ))}
      {name.slice(parts.at(-1)![1])}
    </span>
  );
}
