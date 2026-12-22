import { useRef, type ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Page } from '../../ui/Page';
import styles from './Settings.module.css';
import { useCosts, UsualCosts } from './UsualCosts';
import { YourData } from './YourData';

/** `children`: who she is, and signing out. */
export function Settings({ children }: { children: ReactNode }) {
  const saveButton = useRef<HTMLButtonElement>(null);
  const costs = useCosts(saveButton);
  return (
    <Page
      title="Settings" back="/" pink edge wide
      actions={costs.dirty && <Button ref={saveButton} onClick={costs.submit}>Save</Button>}
    >
      <div className={styles.page}>
        <div className={styles.side}><UsualCosts costs={costs} /></div>
        <div className={styles.side}>
          <YourData />
          <Card large className={styles.account}>{children}</Card>
        </div>
      </div>
    </Page>
  );
}
