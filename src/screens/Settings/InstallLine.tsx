import { useInstall } from '../../app/install';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import styles from './Settings.module.css';

/** Only while the phone offers it. */
export function InstallLine() {
  const install = useInstall();
  if (!install) return null;
  return (
    <Card className={styles.line}>
      <span className={styles.title}>Put Fofa on your home screen</span>
      <Button kind="quiet" onClick={install}>Install</Button>
    </Card>
  );
}
