import { useRef, type ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Page } from '../../ui/Page';
import { HourlyRate, useRate } from './HourlyRate';
import { InstallLine } from './InstallLine';
import styles from './Settings.module.css';
import { UsualCosts } from './UsualCosts';
import { YourData } from './YourData';

/** `children`: who she is, and signing out. */
export function Settings({ children }: { children: ReactNode }) {
  const saveButton = useRef<HTMLButtonElement>(null);
  const rate = useRate(saveButton);
  return (
    <Page
      title="Settings" back="/" pink edge
      actions={rate.dirty && <Button ref={saveButton} onClick={rate.submit}>Save</Button>}
    >
      <div className={styles.page}>
        <HourlyRate rate={rate} />
        <YourData />
        <UsualCosts />
        <InstallLine />
        <Card large className={styles.account}>{children}</Card>
      </div>
    </Page>
  );
}
