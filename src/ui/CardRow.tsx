// A list of things as cards: the drawing on its tint, the name, and under it a note on the
// left and an amount on the right.
//
//   <CardList>
//     <CardRow href="/pantry/1" name="Flour" tint={…} picture={<IngredientPicture … />} note="1 kg" value="0,89 €" />
//   </CardList>
import type { ReactNode, Ref } from 'react';
import { Link } from 'wouter';
import styles from './CardRow.module.css';
import { longestWord } from './fit';
import type { Moves } from './opened';

/** One column on phones, two from 760 px. `ref`: from `useRows`, when she can delete or bring back one. */
export function CardList({ children, ref }: { children: ReactNode; ref?: Ref<HTMLUListElement> }) {
  return <ul ref={ref} className={styles.list}>{children}</ul>;
}

export type CardRowProps = {
  name: string;
  /** The name as it is drawn, when that is more than its text: with the part she searches for in bold. */
  shownName?: ReactNode;
  /** The colour behind the picture, as cakeTint and ingredientTint give it. */
  tint: string;
  /** A drawing. It is made as wide as its place. */
  picture: ReactNode;
  /** Under the name, on the left. */
  note?: ReactNode;
  /** The amount on the right: large. It gets a line of its own when both don't fit. */
  value?: ReactNode;
  /** Under both, such as a bar. */
  footer?: ReactNode;
  /** A control of its own at the right, such as a switch. A tap there doesn't open the card. */
  side?: ReactNode;
  /** What a tap opens, for screen readers, when the name doesn't say it. */
  describe?: string;
  /** From `useOpened`, when the card opens a CoverPage. */
  moves?: Moves;
  /** What it opens is open now, beside the list. */
  current?: boolean;
} & (
  /** Opens a screen. `onOpen` runs first: `open(id)` of `useOpened`. */
  | { href: string; onOpen?: () => void; onClick?: undefined }
  /** Does something here, such as opening a panel. */
  | { onClick: () => void; href?: undefined; onOpen?: undefined }
);

export function CardRow({
  name, shownName, tint, picture, note, value, footer, side, describe, moves, current, href, onOpen, onClick,
}: CardRowProps) {
  const content = (
    <>
      <span className={styles.tile} style={{ background: tint, ...moves?.tint }} aria-hidden="true">
        <span style={moves?.picture}>{picture}</span>
      </span>
      <span className={styles.text}>
        <span className={styles.name} style={longestWord(name)} data-name>
          <span style={moves?.title}>{shownName ?? name}</span>
        </span>
        {(note || value) && (
          <span className={styles.amounts}>
            <span className={styles.note}>{note}</span>{' '}
            {value && <span className={styles.value} data-price>{value}</span>}
          </span>
        )}
        {footer}
      </span>
    </>
  );
  return (
    <li className={styles.item}>
      <div className={styles.card}>
        {href !== undefined
          ? <Link href={href} onClick={onOpen} className={styles.main} aria-description={describe} aria-current={current || undefined}>{content}</Link>
          : <button type="button" onClick={onClick} className={styles.main} aria-description={describe}>{content}</button>}
        {side && <div className={styles.side}>{side}</div>}
      </div>
    </li>
  );
}
