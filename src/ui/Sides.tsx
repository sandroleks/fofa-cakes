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
import type { KeyboardEvent, ReactNode, Ref } from 'react';
import styles from './Sides.module.css';

export function Sides({ both, children }: { both: boolean; children: ReactNode }) {
  return <div className={both ? styles.both : styles.one} data-both={both || undefined}>{children}</div>;
}

export function ListSide({ both, ref, children }: { both: boolean; ref?: Ref<HTMLDivElement>; children: ReactNode }) {
  return <div ref={ref} className={styles.list} data-list data-scrolls={both || undefined} onKeyDown={both ? upAndDown : undefined}>{children}</div>;
}

/** From one card to the next. Tab does that as well, and also reaches everything else. */
function upAndDown(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const cards = [...event.currentTarget.querySelectorAll<HTMLElement>('li:not([data-leaving]) a')];
  const at = cards.indexOf(event.target as HTMLElement);
  if (at < 0) return;
  event.preventDefault();
  cards[at + step]?.focus();
}

export function OpenSide({ children }: { children: ReactNode }) {
  return <div className={styles.open} data-open>{children}</div>;
}

/** In an OpenSide while nothing is open, or what was opened is gone. */
export function NothingOpen({ picture, children }: { picture?: ReactNode; children?: ReactNode }) {
  return <aside className={styles.nothing}>{picture}<p>{children}</p></aside>;
}
