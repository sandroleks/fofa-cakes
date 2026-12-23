// The first moments, before her cakes are there: the head of the page she is about to see, and after
// 400 ms grey cards in the place of hers. No words and no wheel, so that nothing has to go again.
import { useLocation } from 'wouter';
import { Nav } from '../ui/Nav';
import { Page } from '../ui/Page';
import app from './App.module.css';
import styles from './Placeholder.module.css';

const LISTS: Record<string, string> = { '/': 'Cakes', '/pantry': 'Pantry', '/menu': 'Menu' };

/**
 * `known`: it is sure that she is signed in. Until then it may be the sign-in page that comes, which is pink at the top as well.
 * `at`: the address, if it isn't the one of the browser.
 */
export function Placeholder({ known, at }: { known: boolean; at?: string }) {
  const [location] = useLocation();
  const title = LISTS[at ?? location];
  return (
    <div className={app.shell} data-placeholder>
      {known && title ? (
        <>
          <Nav />
          <Page title={title} pink main wide edge><Cards count={5} /></Page>
        </>
      ) : (
        <>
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
