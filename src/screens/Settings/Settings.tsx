import type { ReactNode } from 'react';
import { Card } from '../../ui/Card';
import { Page } from '../../ui/Page';
import styles from './Settings.module.css';
import { UsualCosts } from './UsualCosts';
import { YourData } from './YourData';

/** `children`: who she is, and signing out. */
export function Settings({ children }: { children: ReactNode }) {
  return (
    <Page title="Settings" back="/" pink edge wide>
      <div className={styles.page}>
        <UsualCosts />
        <div className={styles.side}>
          <YourData />
          <Card large className={styles.account}>{children}</Card>
        </div>
      </div>
    </Page>
  );
}
