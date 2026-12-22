// Something she can do, as a row in a card or a panel: an icon on its tint, what it is, and a few
// words about it.
import type { LucideIcon } from 'lucide-react';
import type { ChangeEvent, ReactNode } from 'react';
import { Link } from 'wouter';
import type { Tint } from '../drawings/tints';
import { IconTile } from '../ui/IconTile';
import styles from './ActionRow.module.css';

export function ActionRows({ children }: { children: ReactNode }) {
  return <div className={styles.rows}>{children}</div>;
}

type Props = {
  icon: LucideIcon;
  tint: Tint;
  title: string;
  note?: ReactNode;
  /** An icon at the right: what a tap leads to. */
  end?: LucideIcon;
  danger?: boolean;
} & (
  | { onClick: () => void; disabled?: boolean; href?: undefined; onFile?: undefined }
  | { href: string; onClick?: undefined; onFile?: undefined }
  /** Lets her choose a file. */
  | { onFile: (file: File) => void; href?: undefined; onClick?: undefined }
  /** Nothing to do here now. */
  | { onClick?: undefined; href?: undefined; onFile?: undefined }
);

export function ActionRow({ icon, tint, title, note, end: End, danger, ...how }: Props) {
  const className = danger ? `${styles.row} ${styles.danger}` : styles.row;
  const content = (
    <>
      <IconTile icon={icon} tint={tint} />
      <span className={styles.text}>
        <span className={styles.title}>{title}</span>{' '}
        {note && <span className={styles.note}>{note}</span>}
      </span>
      {End && <End aria-hidden size={22} strokeWidth={1.9} className={styles.end} />}
    </>
  );
  if (how.href !== undefined) return <Link href={how.href} className={className}>{content}</Link>;
  if (how.onClick) return <button type="button" className={className} disabled={how.disabled} onClick={how.onClick}>{content}</button>;
  if (how.onFile) {
    const { onFile } = how;
    const onChange = ({ target }: ChangeEvent<HTMLInputElement>) => {
      const file = target.files?.[0];
      if (file) onFile(file);
      target.value = ''; // so that the same file can be chosen again
    };
    return (
      <label className={className}>
        {/* Some phones know a copy only as a file, and would show it in grey. */}
        <input type="file" accept="application/json,.json,text/plain,application/octet-stream" onChange={onChange} />
        {content}
      </label>
    );
  }
  return <div className={`${className} ${styles.still}`}>{content}</div>;
}
