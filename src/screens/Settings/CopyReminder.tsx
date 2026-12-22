import { Button } from '../../ui/Button';
import styles from './CopyReminder.module.css';
import { dayText, useCopies } from './copies';

/** Under her cakes, after a month without a copy. She lost everything once: this is the calm version of a warning. */
export function CopyReminder() {
  const { last, due, save } = useCopies();
  if (!due) return null;
  return (
    <div className={styles.reminder}>
      <p>{last ? `Your last copy is from ${dayText(last)}.` : 'You haven’t saved a copy of your cakes yet.'}</p>
      <Button kind="quiet" onClick={save}>Save a copy</Button>
    </div>
  );
}
