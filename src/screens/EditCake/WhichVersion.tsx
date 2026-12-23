// The question when another device changed the cake, or deleted it, since she opened it here.
import { useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import type { Cake, ShownCake } from '../../domain/types';
import { recipeOn } from '../../domain/versions';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { tellApart } from './editing';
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
  const [ours, others] = theirs ? tellApart(mine, theirs) : ['', ''];
  /** With the price as it would be stored. */
  const withPrice = (text: string, cake: Cake) => {
    const cost = costOf(cake);
    // A number and its unit stay on one line.
    const whole = text.replace(/(\d) /g, '$1\u00a0');
    return cost.problems.length === 0 ? `${whole}, ${eur(cost.price)}` : whole;
  };
  return (
    <Sheet title={theirs ? 'Which version is right?' : 'This cake was deleted on another device'} open onClose={onClose}>
      {/* Takes the focus, so the question is read first and a second Enter chooses nothing. */}
      <p tabIndex={-1} data-autofocus className={styles.question}>
        {theirs
          ? <>The recipe of <b>{theirs.name}</b> was also changed on another device. Which one do you want to keep?</>
          : <>Your version of <b>{mine.name}</b> is still here.</>}
      </p>
      <Button full onClick={onMine}>{theirs ? `My version: ${withPrice(ours, recipeOn(mine, theirs))}` : 'Save it as a new cake'}</Button>
      <Button full kind="outline" onClick={onTheirs}>{theirs ? `Other device: ${withPrice(others, theirs)}` : 'Discard my changes'}</Button>
    </Sheet>
  );
}
