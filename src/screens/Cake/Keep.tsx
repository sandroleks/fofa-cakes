import { eur } from '../../domain/format';
import { isLoss } from '../../domain/price';
import styles from './Keep.module.css';

/**
 * "You keep 24,45 €" or "You lose 1,20 €": always in words, never by colour alone.
 * `amount` comes from `shownKeep`.
 */
export function Keep({ amount }: { amount: number }) {
  const loss = isLoss(amount);
  return (
    <span className={loss ? `${styles.keep} ${styles.loss}` : styles.keep}>
      {loss ? 'You lose' : 'You keep'} {eur(Math.abs(amount))}
    </span>
  );
}
