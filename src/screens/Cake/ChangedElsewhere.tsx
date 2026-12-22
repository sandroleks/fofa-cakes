import { useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import type { Cake, ShownCake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakeTile } from '../../ui/CakePicture';
import { Sheet } from '../../ui/Sheet';
import styles from './ChangedElsewhere.module.css';

export interface Conflict {
  name: string;
  /** The other device's cake, with her price. */
  mine: ShownCake;
  /** Null when the cake was deleted on the other device. */
  theirs: Cake | null;
  keepMine(mine: ShownCake): void;
}

/** Which price counts, when two devices changed it? */
export function ChangedElsewhere({ conflict, onMine, onTheirs }: {
  conflict: Conflict | null;
  onMine: (conflict: Conflict) => void;
  /** `result` says what counts now. Also called when she closes the panel. */
  onTheirs: (conflict: Conflict, result: string) => void;
}) {
  const { costOf } = useWorkspace();
  if (!conflict) return null;
  const { name, mine, theirs } = conflict;
  /** Null when there is no price to show: an incomplete cake with the suggested one. */
  const shown = (cake: Cake): string | null => {
    const cost = costOf(cake);
    return cake.myPrice !== null || cost.problems.length === 0 ? eur(cost.price) : null;
  };
  const other = theirs && shown(theirs);
  const hers = shown(mine);
  const leave = () => onTheirs(conflict, other ? `Kept ${other}` : 'Kept the other device’s price');
  return (
    <Sheet
      // The next question is a new one, also for the focus and for screen readers.
      key={mine.after ?? mine.id}
      title={theirs ? 'Which price is right?' : 'This cake was deleted on another device'}
      open
      onClose={leave}
    >
      {/* Takes the focus, so the question is read first and a second Enter chooses nothing. */}
      <div tabIndex={-1} data-autofocus className={styles.cake}>
        <CakeTile cake={theirs ?? mine} size={64} />
        <p>
          {theirs
            ? <>The price of <b>{name}</b> was also changed on another device.</>
            : <>You can bring <b>{name}</b> back with your price, {hers ?? 'the suggested one'}.</>}
        </p>
      </div>
      <Button full onClick={() => onMine(conflict)}>
        {theirs ? `My price${hers ? `: ${hers}` : ''}` : 'Bring it back'}
      </Button>
      <Button full kind="outline" onClick={leave}>
        {theirs ? `Other device${other ? `: ${other}` : ''}` : 'Leave it deleted'}
      </Button>
    </Sheet>
  );
}
