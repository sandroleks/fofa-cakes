import { TrendingDown } from 'lucide-react';
import type { CSSProperties, Ref } from 'react';
import { eur } from '../../domain/format';
import { isLoss, keptPercent, keptShare, shownKeep } from '../../domain/price';
import { Amount } from '../../ui/Amount';
import { useTyping } from '../../ui/typing';
import styles from './KeepPanel.module.css';

const RADIUS = 31;
const AROUND = 2 * Math.PI * RADIUS;

/**
 * The answer: what she keeps of a price, large and in one bold colour, with a ring for its
 * share. `known` is false while there is no price to answer for.
 */
export function KeepPanel({ price, cost, known, ref }: {
  price: number;
  cost: number;
  known: boolean;
  ref?: Ref<HTMLElement>;
}) {
  const typing = useTyping();
  const keep = shownKeep(price, cost);
  const loss = known && isLoss(keep);
  const share = known ? keptShare(price, cost) : 0;
  const percent = keptPercent(price, cost);
  return (
    <section ref={ref} aria-label="What you keep" style={{ '--letters': eur(Math.abs(keep)).length } as CSSProperties} data-keep={known ? undefined : 'unknown'}
      className={[styles.panel, loss && styles.loss, !known && styles.unknown, typing && styles.low].filter(Boolean).join(' ')}>
      <p>
        <span className={styles.words}>{loss ? 'You lose' : 'You keep'}</span>{' '}
        {/* A new one when it turns into a loss: counting down to it would show amounts that were never true. */}
        {known
          ? <Amount key={String(loss)} value={Math.abs(keep)} className={styles.amount} />
          : <span className={styles.amount}><span aria-hidden="true">–</span></span>}
      </p>
      <div className={styles.ring} {...(known && !loss
        ? { role: 'img', 'aria-label': `You keep ${percent} percent of the price` }
        : { 'aria-hidden': true })}>
        <svg viewBox="0 0 76 76">
          <circle className={styles.track} cx="38" cy="38" r={RADIUS} />
          <circle data-ring className={styles.part} cx="38" cy="38" r={RADIUS}
            style={{ strokeDasharray: AROUND, strokeDashoffset: AROUND * (1 - share), opacity: share > 0 ? 1 : 0 }} />
        </svg>
        <span className={styles.middle}>
          {loss ? <TrendingDown size={28} strokeWidth={2.4} /> : known && `${percent}%`}
        </span>
      </div>
    </section>
  );
}
