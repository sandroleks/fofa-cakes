import { isLoss } from '../../domain/price';
import { Amount } from '../../ui/Amount';
import { Keep } from './Keep';
import styles from './PriceBar.module.css';

/** Splits the price into what the cake costs and what she keeps. */
export function PriceBar({ price, total }: { price: number; total: number }) {
  const keep = price - total;
  const loss = isLoss(keep);
  const share = loss || !(price > 0) ? 100 : (total / price) * 100;
  // The texts start under their own part, but always have room for themselves.
  const left = loss ? 60 : share;
  const columns = `minmax(max-content, ${left}fr) minmax(max-content, ${100 - left}fr)`;
  return (
    <div>
      <div className={styles.bar} style={{ gap: share < 100 ? 4 : 0 }} data-share aria-hidden="true">
        <span className={styles.cost} style={{ flexGrow: share }} />
        <span className={styles.kept} style={{ flexGrow: 100 - share }} />
      </div>
      <div className={styles.texts} style={{ gridTemplateColumns: columns }}>
        <span className={styles.costText}>It costs you <Amount value={total} /></span>
        <Keep amount={keep} stacked />
      </div>
    </div>
  );
}
