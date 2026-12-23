import { Ellipsis, Share, SquarePlus } from 'lucide-react';
import { useState } from 'react';
import { inSafari, useInstall } from '../../app/install';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Sheet } from '../../ui/Sheet';
import styles from './Settings.module.css';

const TITLE = 'Put Fofa on your home screen';

/** Only while the phone offers it, or in Safari on an iPhone, which leaves it to her. */
export function InstallLine() {
  const install = useInstall();
  const [showing, setShowing] = useState(false);
  if (!install && !inSafari()) return null;
  return (
    <Card className={`${styles.line} ${styles.offer}`}>
      <span className={styles.title}>{TITLE}</span>
      {install ? <Button kind="quiet" onClick={install}>Install</Button>
        : <Button kind="quiet" onClick={() => setShowing(true)}>Show me how</Button>}
      <Sheet title={TITLE} open={showing} onClose={() => setShowing(false)}>
        <ol className={styles.steps}>
          <li>
            <span className={styles.symbol}><Share aria-hidden size={24} strokeWidth={1.9} /></span>
            <span>
              Tap <b>Share</b>.
              <span className={styles.hint}> If you don’t see it, tap <Ellipsis role="img" aria-label="the three dots" size={20} strokeWidth={2.2} /> first.</span>
            </span>
          </li>
          <li>
            <span className={styles.symbol}><SquarePlus aria-hidden size={24} strokeWidth={1.9} /></span>
            <span>Scroll down and tap <b>Add to Home Screen</b>.</span>
          </li>
          <li>
            <span className={styles.symbol} aria-hidden="true">Add</span>
            <span>Tap <b>Add</b>, at the top.</span>
          </li>
        </ol>
        <p className={styles.hint}>You’ll sign in once more there. Then Fofa also opens without a connection, and keeps what you type.</p>
      </Sheet>
    </Card>
  );
}
