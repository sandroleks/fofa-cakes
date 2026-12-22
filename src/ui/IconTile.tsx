import type { LucideIcon } from 'lucide-react';
import type { Tint } from '../drawings/tints';
import styles from './IconTile.module.css';

/** A small icon on a tint, before a row that has no drawing of its own. Decoration only. */
export function IconTile({ icon: Icon, tint }: { icon: LucideIcon; tint: Tint }) {
  return (
    <span className={styles.tile} style={{ background: `var(--tint-${tint})` }} aria-hidden="true">
      <Icon size={22} strokeWidth={1.9} />
    </span>
  );
}
