import { isLoss } from '../../domain/price';
import { Amount } from '../../ui/Amount';
import styles from './Keep.module.css';

/** "You keep 24,45 €" or "You lose 1,20 €": always in words, never by colour alone. */
export function Keep({ amount, stacked }: { amount: number; stacked?: boolean }) {
  const loss = isLoss(amount);
  return (
    <span className={[styles.keep, loss && styles.loss, stacked && styles.stacked].filter(Boolean).join(' ')}>
      {loss ? 'You lose' : 'You keep'}{' '}
      {/* A new one when it turns into a loss: counting down to it would show amounts that were never true. */}
      <Amount key={String(loss)} value={Math.abs(amount)} />
    </span>
  );
}
