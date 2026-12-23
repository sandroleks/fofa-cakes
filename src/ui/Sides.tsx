// Two sides of one page: a list, and what is open from it. From 1024 px they stand side by side, and
// each scrolls by itself. On a phone only one of them is there.
//
//   <Sides both={…}>
//     {… && <ListSide both={…}>…</ListSide>}
//     {… && <OpenSide>…</OpenSide>}
//   </Sides>
//
// Each keeps its place in the tree, whether the other is there or not, so that nothing begins anew
// when the window gets wider or narrower.
import type { ReactNode, Ref } from 'react';
import styles from './Sides.module.css';

export function Sides({ both, children }: { both: boolean; children: ReactNode }) {
  return <div className={both ? styles.both : styles.one} data-both={both || undefined}>{children}</div>;
}

export function ListSide({ both, ref, children }: { both: boolean; ref?: Ref<HTMLDivElement>; children: ReactNode }) {
  return <div ref={ref} className={styles.list} data-list data-scrolls={both || undefined}>{children}</div>;
}

export function OpenSide({ ref, children }: { ref?: Ref<HTMLDivElement>; children: ReactNode }) {
  return <div ref={ref} className={styles.open} data-open>{children}</div>;
}

/** Beside the list while nothing is open. */
export function NothingOpen({ picture, children }: { picture?: ReactNode; children?: ReactNode }) {
  return <OpenSide><aside className={styles.nothing}>{picture}{children}</aside></OpenSide>;
}
