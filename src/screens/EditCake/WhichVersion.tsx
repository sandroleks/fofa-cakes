// The question when another device changed the cake, or deleted it, since she opened it here.
import { useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import type { Cake, ShownCake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakeTile } from '../../ui/CakePicture';
import { Sheet } from '../../ui/Sheet';
import { hersOn } from './editing';
import styles from './WhichVersion.module.css';

export function WhichVersion({ mine, theirs, onMine, onTheirs, onClose }: {
  mine: ShownCake;
  /** Null when it was deleted there. */
  theirs: Cake | null;
  onMine: () => void;
  onTheirs: () => void;
  onClose: () => void;
}) {
  const { costOf } = useWorkspace();
  /** What tells the two apart at a glance, as each would be stored. */
  const about = (cake: Cake) => {
    const cost = costOf(cake);
    const count = `${cake.lines.length} ingredient${cake.lines.length === 1 ? '' : 's'}`;
    return cost.problems.length === 0 ? `${count}, ${eur(cost.price)}` : count;
  };
  return (
    <Sheet title={theirs ? 'Which version is right?' : 'This cake was deleted on another device'} open onClose={onClose}>
      {/* Takes the focus, so the question is read first and a second Enter chooses nothing. */}
      <div tabIndex={-1} data-autofocus className={styles.cake}>
        <CakeTile cake={theirs ?? mine} size={64} />
        <p>
          {theirs
            ? <>The recipe of <b>{theirs.name}</b> was also changed on another device. Which one do you want to keep?</>
            : <>Your version of <b>{mine.name}</b> is still here.</>}
        </p>
      </div>
      <Button full onClick={onMine}>{theirs ? `My version: ${about(hersOn(mine, theirs))}` : 'Save it as a new cake'}</Button>
      <Button full kind="outline" onClick={onTheirs}>{theirs ? `Other device: ${about(theirs)}` : 'Discard my changes'}</Button>
    </Sheet>
  );
}
