import { useRef, type ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Page } from '../../ui/Page';
import { HourlyRate, useRate } from './HourlyRate';
import { InstallLine } from './InstallLine';
import styles from './Settings.module.css';
import { UsualCosts } from './UsualCosts';
import { YourData } from './YourData';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
/** When this version was built (vite.config.ts), in the phone's own time: so that anyone can say which one it is. */
const built = new Date(import.meta.env.VITE_BUILT);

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
        {built.getTime() > 0 && <p className={styles.version}>Version of {day.format(built)}, {time.format(built)}</p>}
      </div>
    </Page>
  );
}
