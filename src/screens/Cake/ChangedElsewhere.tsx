import { useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import type { Cake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import styles from './ChangedElsewhere.module.css';
import { Keep } from './Keep';

export interface Conflict {
  mine: Cake;
  /** Null when the cake was deleted on the other device. */
  theirs: Cake | null;
}

export function ChangedElsewhere({ conflict, onMine, onTheirs }: {
  conflict: Conflict | null;
  onMine: (conflict: Conflict) => void;
  onTheirs: (conflict: Conflict) => void;
}) {
  const deleted = conflict !== null && conflict.theirs === null;
  return (
    <Sheet
      title={deleted ? 'This cake was deleted on another device' : 'This cake was changed on another device'}
      open={conflict !== null}
      onClose={() => { if (conflict) onTheirs(conflict); }}
    >
      {conflict && (
        <>
          {/* Takes the focus, so the question is read first and a second Enter chooses nothing. */}
          <p tabIndex={-1} data-autofocus className={styles.question}>
            {deleted
              ? <>Your new price for {conflict.mine.name} isn’t saved. You can bring the cake back with it.</>
              : <>Which price should {conflict.mine.name} have?</>}
          </p>
          {conflict.theirs && (
            <dl className={styles.prices}>
              <Price label="Your price" cake={{ ...conflict.theirs, myPrice: conflict.mine.myPrice }} />
              <Price label="On the other device" cake={conflict.theirs} />
            </dl>
          )}
          <div className={styles.buttons}>
            <Button full onClick={() => onMine(conflict)}>{deleted ? 'Bring it back' : 'Keep my version'}</Button>
            <Button full kind="outline" onClick={() => onTheirs(conflict)}>
              {deleted ? 'Leave it deleted' : 'Use the other version'}
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function Price({ label, cake }: { label: string; cake: Cake }) {
  const cost = useWorkspace().costOf(cake);
  const complete = cost.problems.length === 0;
  return (
    <div className={styles.price}>
      <dt>{label}{cake.myPrice === null && <span className={styles.note}>, suggested</span>}</dt>
      <dd className={styles.amount}>{complete || cake.myPrice !== null ? eur(cost.price) : 'No price'}</dd>
      {complete && <dd className={styles.keep}><Keep amount={cost.keep} /></dd>}
    </div>
  );
}
