import { CakeSlice, Milk, Smartphone } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import styles from './Nav.module.css';

const PAGES = [
  { href: '/', label: 'Cakes', icon: CakeSlice, holds: '/cakes' },
  { href: '/pantry', label: 'Pantry', icon: Milk, holds: '/pantry' },
  { href: '/menu', label: 'Menu', icon: Smartphone, holds: '/menu' },
];

/** At the bottom on phones, a column on the left from 1024 px. */
export function Nav() {
  const [location] = useLocation();
  return (
    <nav className={styles.nav} aria-label="Main">
      {PAGES.map(({ href, label, icon: Icon, holds }) => {
        const current = location === href || location === holds || location.startsWith(`${holds}/`);
        return (
          // The page already open isn't added to history again.
          <Link key={href} href={href} replace={location === href} className={styles.item}
            aria-current={current ? 'page' : undefined}>
            <span className={styles.pill}><Icon aria-hidden size={22} strokeWidth={1.9} /></span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
