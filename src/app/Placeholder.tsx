// The first moments, before her cakes are there: the head of the page she is about to see, and after
// 400 ms grey cards in the place of hers. No words and no wheel, so that nothing has to go again.
import { Image, Plus } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button } from '../ui/Button';
import { Nav } from '../ui/Nav';
import { Page, type PageProps } from '../ui/Page';
import { ListSide, NothingOpen, OpenSide, Sides } from '../ui/Sides';
import { isCakePage, useWide } from '../ui/wide';
import app from './App.module.css';
import styles from './Placeholder.module.css';

/** Keeps the room of the button beside the title: at a large text size it lies under it, and makes the head higher. */
const room = (icon: typeof Plus, text: string) => <span className={styles.room} aria-hidden="true"><Button icon={icon} disabled>{text}</Button></span>;

/** The heads of the three lists, as high as they will be. */
const HEADS: Record<string, PageProps> = {
  '/': { title: 'Cakes', actions: room(Plus, 'Add cake') },
  '/pantry': { title: 'Pantry', actions: room(Plus, 'Add ingredient') },
  '/menu': { title: 'Menu', actions: room(Image, 'Make posters'), tools: <p className={`${styles.room} ${styles.count}`}>0 of 0 cakes on the menu</p> },
};
/** On a wide screen the menu has its button and its count beside the cakes. */
export const useHead = (path: string): PageProps | undefined => (useWide() && path === '/menu' ? { title: 'Menu' } : HEADS[path]);

/**
 * `known`: it is sure that she is signed in. Until then it may be the sign-in page that comes, which is pink at the top as well.
 * `at`: the address, if it isn't the one of the browser.
 */
export function Placeholder({ known, at }: { known: boolean; at?: string }) {
  const [location] = useLocation();
  const path = at ?? location;
  const wide = useWide();
  const head = useHead(path);
  const cake = isCakePage(path);
  return (
    <div className={app.shell} data-placeholder>
      {known && wide && (path === '/' || cake) ? (
        <>
          <Nav />
          <Sides both>
            <ListSide both><Page {...HEADS['/']!} pink main wide edge aside={cake}><Cards count={5} /></Page></ListSide>
            {cake ? <OpenSide><div className={styles.head} /><div className={styles.one}><Cards count={1} /></div></OpenSide> : <OpenSide><NothingOpen /></OpenSide>}
          </Sides>
        </>
      ) : known && head ? (
        <>
          <Nav />
          <Page {...head} pink main wide edge><div className={path === '/menu' ? styles.beside : undefined}><Cards count={5} /></div></Page>
        </>
      ) : (
        <>
          {known && wide && <Nav />}
          <div className={styles.head} />
          {known && <main className={styles.one}><Cards count={1} /></main>}
        </>
      )}
      <p role="status" className={styles.spoken}>Loading…</p>
    </div>
  );
}

function Cards({ count }: { count: number }) {
  return (
    <div className={styles.cards} data-grey aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.card}>
          <span className={styles.tile} />
          <span className={styles.lines}><span /><span /></span>
        </div>
      ))}
    </div>
  );
}
