// The page of one thing with a picture of its own: a tall tinted header with the picture,
// and a white card over its lower edge with the title and the most important content.
//
// Coming from a list, the picture and the title move here from the card she tapped, and
// back again (see opened.ts).
import { useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { ActionBar } from './ActionBar';
import { Card } from './Card';
import styles from './CoverPage.module.css';
import { longestWord } from './fit';
import { movesOf, rememberOpened, type ListName } from './opened';
import { Back, useScrolledAway } from './Page';
import { TopLinePlace } from './TopLine';
import { BesideList } from './wide';

export interface CoverPageProps {
  /** The list it is opened from, as in that list's `useOpened`, and its id there. */
  list: ListName;
  id: string;
  title: string;
  subtitle?: ReactNode;
  /** The colour behind the picture, as cakeTint and ingredientTint give it. */
  tint: string;
  /** A CakePicture. It is drawn 262 px wide, and smaller on small phones. */
  picture: ReactNode;
  /** Where the back button goes if this screen was opened directly. */
  back: string;
  /** One icon button at the top right: More actions. */
  actions?: ReactNode;
  /** In the card, under the title. */
  lead?: ReactNode;
  /** One or two full-width buttons that are always in reach. */
  buttons?: ReactNode;
  /** What the card's question comes to: right under it. */
  answer?: ReactNode;
  /** Under both; beside them on a computer. */
  children?: ReactNode;
}

export function CoverPage({ list, id, title, subtitle, tint, picture, back, actions, lead, answer, buttons, children }: CoverPageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const header = useRef<HTMLElement>(null);
  const edge = useRef<HTMLSpanElement>(null);
  const collapsed = useScrolledAway(heading, () => {}, true);
  /** The card has reached the bar, which is see-through until then. */
  const solid = useScrolledAway(edge, () => {}, true) || collapsed;
  const moves = movesOf(list);
  const beside = useContext(BesideList);

  useLayoutEffect(() => rememberOpened(list, id), [list, id]);
  usePhoneColour(header, tint);

  return (
    <>
      <div className={styles.bar} style={solid ? { background: tint } : undefined}
        data-bar data-head data-solid={solid || undefined} data-collapsed={collapsed || undefined} data-cover={actions ? 'beside' : ''}>
        <div className={`${styles.column} ${styles.row}`}>
          {!beside && <Back href={back} />}
          <TopLinePlace />
          {collapsed ? <span className={styles.small} data-title aria-hidden="true">{title}</span> : <span className={styles.space} />}
          {actions}
        </div>
      </div>
      <header ref={header} data-head className={styles.header} style={{ background: tint, ...moves.tint }} />
      <main className={`${styles.column} ${styles.content}`}>
        <div className={styles.picture}><span style={moves.picture}>{picture}</span></div>
        <Card large className={styles.card}>
          <span ref={edge} className={styles.edge} />
          <div className={styles.heading}>
            <h1 ref={heading} className={styles.title} style={{ ...longestWord(title), ...moves.title }}>{title}</h1>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          {lead}
        </Card>
        <div className={styles.rest}>
          <div className={styles.answer}>{answer}</div>
          <div className={styles.more}>{children}</div>
        </div>
      </main>
      {buttons && <ActionBar>{buttons}</ActionBar>}
    </>
  );
}

/**
 * The phone's own bar at the top takes the colour of the header: Android by the page's theme colour,
 * iOS 26 by the canvas (base.css), which has that colour as far down as the header here, so that it is
 * there while screens change as well.
 */
function usePhoneColour(header: RefObject<HTMLElement | null>, tint: string) {
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const { backgroundColor, height } = getComputedStyle(header.current!);
    style.setProperty('--canvas', backgroundColor);
    style.setProperty('--canvas-top', height);
    const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
    const before = meta?.content;
    if (meta) meta.content = backgroundColor;
    return () => {
      style.removeProperty('--canvas');
      style.removeProperty('--canvas-top');
      if (meta) meta.content = before!;
    };
  }, [header, tint]);
}
