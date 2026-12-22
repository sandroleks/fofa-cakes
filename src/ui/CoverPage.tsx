// The page of one thing with a picture of its own: a tall tinted header with the picture,
// and a white card over its lower edge with the title and the most important content.
//
// Coming from a list, the picture and the title move here from the card she tapped, and
// back again (see opened.ts).
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { ActionBar } from './ActionBar';
import { Card } from './Card';
import styles from './CoverPage.module.css';
import { MOVES, rememberOpened } from './opened';
import { Back, useScrolledAway } from './Page';

export interface CoverPageProps {
  /** Of the thing, as in the list it was opened from. */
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
  /** Under the card; beside it on a computer. */
  children?: ReactNode;
}

export function CoverPage({ id, title, subtitle, tint, picture, back, actions, lead, buttons, children }: CoverPageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const header = useRef<HTMLElement>(null);
  const collapsed = useScrolledAway(heading, () => {}, true);

  const longest = Math.max(...title.split(/[\s-]+/).map((word) => word.length), 1);

  useLayoutEffect(() => rememberOpened(id), [id]);
  usePhoneColour(header, tint);

  return (
    <>
      <div className={styles.bar} style={collapsed ? { background: tint } : undefined} data-bar data-collapsed={collapsed || undefined}>
        <div className={`${styles.column} ${styles.row}`}>
          <Back href={back} />
          {collapsed ? <span className={styles.small} aria-hidden="true">{title}</span> : <span className={styles.space} />}
          {actions}
        </div>
      </div>
      <header ref={header} className={styles.header} style={{ background: tint, ...MOVES.tint }} />
      <main className={`${styles.column} ${styles.content}`}>
        <div className={styles.picture}><span style={MOVES.picture}>{picture}</span></div>
        <Card large className={styles.card}>
          <div className={styles.heading}>
            <h1 ref={heading} className={styles.title} style={{ '--letters': longest, ...MOVES.title } as CSSProperties}>{title}</h1>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          {lead}
        </Card>
        <div className={styles.rest}>{children}</div>
      </main>
      {buttons && <ActionBar beside={Boolean(actions)}>{buttons}</ActionBar>}
    </>
  );
}

/** The phone's own bar at the top takes the colour of the header. */
function usePhoneColour(header: RefObject<HTMLElement | null>, tint: string) {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
    if (!meta) return;
    const before = meta.content;
    meta.content = getComputedStyle(header.current!).backgroundColor;
    return () => { meta.content = before; };
  }, [header, tint]);
}
