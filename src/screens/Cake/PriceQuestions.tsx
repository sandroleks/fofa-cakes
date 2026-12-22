// What only she can answer about a price: which one counts when two devices changed it,
// and whether a price she was typing when Fofa was closed is finished. Both come back at
// the next start until they are answered. This lives above the screens.
import { useEffect, useState, type ReactNode } from 'react';
import { usePriceQuestions, useSave, useTyping, useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import { samePrice } from '../../domain/price';
import type { Cake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakeTile } from '../../ui/CakePicture';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { useInField } from '../../ui/typing';
import styles from './PriceQuestions.module.css';
import { usePrices } from './prices';

export function PriceQuestions() {
  const { cakes, costOf } = useWorkspace();
  const save = useSave();
  const typing = useTyping();
  const toast = useToast();
  const { change, tell } = usePrices();
  const [question] = usePriceQuestions();
  /** Closed without an answer: asked again at the next start. */
  const [later, setLater] = useState<readonly string[]>([]);
  const left = typing.left.find(({ cake }) => !later.includes(cake.id));

  /** Null when there is no price to show: an incomplete cake with the suggested one. */
  const shown = (cake: Cake): string | null => {
    const cost = costOf(cake);
    return cake.myPrice !== null || cost.problems.length === 0 ? eur(cost.price) : null;
  };

  // The suggested price, and the same amount typed: nothing she would call a difference.
  const same = question?.theirs && samePrice(costOf(question.mine).price, costOf(question.theirs).price) ? question : null;
  useEffect(() => { if (same) void save.giveUp(same.mine); }, [same, save]);

  // A panel takes the focus, and leaving a field saves what is in it: never while she types.
  const busy = useInField();
  if (busy || same) return null;

  if (question) {
    const { id, mine, theirs } = question;
    const hers = shown(mine);
    const other = theirs && shown(theirs);
    const giveUp = () => {
      const { myPrice } = mine;
      void save.giveUp(mine);
      // Also when she only closed the panel: her price isn't lost without a word.
      if (theirs) toast({ text: other ? `Kept ${other}` : 'Kept the other device’s price', about: theirs.id, undo: () => void save.price(theirs, myPrice) });
    };
    return (
      <Question
        key={id}
        title={theirs ? 'Which price is right?' : 'This cake was deleted on another device'}
        cake={theirs ?? mine}
        text={theirs
          ? <>The price of <b>{mine.name}</b> was also changed on another device.</>
          : <>You can bring <b>{mine.name}</b> back with your price, {hers ?? 'the suggested one'}.</>}
        yes={theirs ? `My price${hers ? `: ${hers}` : ''}` : 'Bring it back'}
        onYes={() => tell(mine.id, theirs ? theirs.myPrice : mine.myPrice, save.keepMine(mine, theirs))}
        no={theirs ? `Other device${other ? `: ${other}` : ''}` : 'Leave it deleted'}
        onNo={giveUp}
        onClose={giveUp}
      />
    );
  }
  if (left) {
    const { cake, price } = left;
    const now = cakes.find((item) => item.id === cake.id);
    const present = now && shown(now);
    return (
      <Question
        key={cake.id}
        title="Not finished"
        cake={now ?? cake}
        text={<>You were typing {eur(price)} for <b>{cake.name}</b>.</>}
        yes={`Use ${eur(price)}`}
        onYes={() => change(cake, price)}
        no={present ? `Leave it at ${present}` : 'Leave it as it is'}
        onNo={() => typing.drop(cake.id)}
        onClose={() => setLater([...later, cake.id])}
      />
    );
  }
  return null;
}

function Question({ title, cake, text, yes, onYes, no, onNo, onClose }: {
  title: string;
  cake: Cake;
  text: ReactNode;
  yes: string;
  onYes: () => void;
  no: string;
  onNo: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} open onClose={onClose}>
      {/* Takes the focus, so the question is read first and a second Enter chooses nothing. */}
      <div tabIndex={-1} data-autofocus className={styles.cake}>
        <CakeTile cake={cake} size={64} />
        <p>{text}</p>
      </div>
      <Button full onClick={onYes}>{yes}</Button>
      <Button full kind="outline" onClick={onNo}>{no}</Button>
    </Sheet>
  );
}
