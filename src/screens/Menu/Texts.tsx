import type { MenuText } from './useMenuChange';
import styles from './Texts.module.css';

const EMPTY = { weightLabel: 'No weight', description: 'No description' } as const;

/** A weight and a description, or one of them, to read before she decides. */
export function Texts({ title, text }: { title?: string; text: Partial<MenuText> }) {
  const shown = (Object.keys(EMPTY) as (keyof MenuText)[]).filter((key) => text[key] !== undefined);
  if (shown.length === 0) return null;
  return (
    <section className={styles.block}>
      {title && <h3>{title}</h3>}
      {shown.map((key) => <p key={key}>{text[key] || EMPTY[key]}</p>)}
    </section>
  );
}
