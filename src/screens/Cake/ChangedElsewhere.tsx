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
  const shown = (cake: Cake): string | null => {
    const cost = costOf(cake);
    return cake.myPrice !== null || cost.problems.length === 0 ? eur(cost.price) : null;
  };
  const other = theirs && shown(theirs);
  const leave = () => onTheirs(conflict, other ? `Kept ${other}` : 'Kept the other version');
  return (
    <Sheet
      title={theirs ? 'This cake was changed on another device' : 'This cake was deleted on another device'}
      open
      onClose={leave}
    >
      {/* Takes the focus, so the question is read first and a second Enter chooses nothing. */}
      <div tabIndex={-1} data-autofocus className={styles.cake}>
        <CakeTile cake={theirs ?? mine} size={64} />
        <div>
          <p className={styles.name}>{name}</p>
          <p>{theirs ? 'Other changes on that device stay.' : `You can bring it back with your price, ${shown(mine) ?? 'the suggested one'}.`}</p>
        </div>
      </div>
      <Button full onClick={() => onMine(conflict)}>
        {theirs ? `Keep ${shown(mine) ?? 'my version'}` : 'Bring it back'}
      </Button>
      <Button full kind="outline" onClick={leave}>
        {theirs ? `Use ${other ?? 'the other version'}` : 'Leave it deleted'}
      </Button>
    </Sheet>
  );
}
