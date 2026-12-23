// What only she can answer about a price: which one counts when two devices changed it,
// and whether a price she was typing when Fofa was closed is finished. Both come back at
// the next start until they are answered. This lives above the screens.
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { usePriceQuestions, useProblems, useSave, useTyping, useWorkspace, type Report } from '../../data/store';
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
  const { reports, dismiss } = useProblems();
  /** The deleted cake she is trying to bring back, until it is back or she gives up. */
  const [tried, setTried] = useState<Cake | null>(null);
  /** The answer hasn't come yet. */
  const [trying, setTrying] = useState(false);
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

  // That it couldn't be brought back is said by the question, which comes again: not twice. Only
  // then: any other time nobody else would say it.
  const speaksFor = tried && (trying || (question?.theirs === null && question.mine.id === tried.id)) ? tried : null;
  useLayoutEffect(() => {
    if (!speaksFor) return;
    reports.filter((report) => isAboutBringingBack(report, speaksFor)).forEach(({ id }) => void dismiss(id));
  }, [reports, speaksFor, dismiss]);

  // A panel takes the focus, and leaving a field saves what is in it: never while she types.
  // And never in the middle of a tap, which would then miss what she tapped.
  const calm = useCalm();
  const key = same ? null : question?.id ?? left?.cake.id ?? null;
  const [asking, setAsking] = useState<string | null>(null);
  if (asking !== key && (key === null || calm)) setAsking(key);
  if (key === null || asking !== key) return null;

  if (question) {
    const { id, mine, theirs } = question;
    const hers = shown(mine);
    const other = theirs && shown(theirs);
    const again = !theirs && mine.id === tried?.id;
    const hasMore = Object.keys(question.fields).length > 1;
    const giveUp = () => {
      const { myPrice } = mine;
      void save.giveUp(mine);
      if (!theirs) setTried(null);
      // Also when she only closed the panel: her price isn't lost without a word.
      if (theirs) toast({ text: other ? `Kept ${other}` : 'Kept the other device’s price', about: theirs.id, undo: () => void save.price(theirs, myPrice) });
    };
    return (
      <Question
        key={id}
        title={theirs ? 'Which price is right?' : question.byHer ? 'You deleted this cake' : 'This cake was deleted on another device'}
        cake={theirs ?? mine}
        text={theirs
          ? <>The price of <b>{mine.name}</b> was also changed on another device.</>
          : again ? 'Couldn’t bring it back. Try again, or leave it deleted.'
          : <>You can bring <b>{mine.name}</b> back with your price, {hers ?? 'the suggested one'}{hasMore ? ', and what you changed for the menu' : ''}.</>}
        yes={theirs ? `My price${hers ? `: ${hers}` : ''}` : again ? 'Try again' : 'Bring it back'}
        onYes={() => {
          const outcome = save.keepMine(mine, theirs);
          tell(mine.id, mine.myPrice, theirs ? theirs.myPrice : mine.myPrice, outcome);
          if (theirs) return;
          setTried(mine);
          setTrying(true);
          void outcome.then(({ kind }) => {
            setTrying(false);
            if (kind === 'saved') setTried(null);
          });
        }}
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

/** Whether a report says that this very cake couldn't be brought back. */
const isAboutBringingBack = ({ what, about }: Report, cake: Cake) => what === 'restore' && about === cake.id;

/** How long after she has left a field, or lifted her finger, a tap can still be on its way, in ms. */
const TAP = 300;

/** False while she is in a text field or taps, and until that tap has done what it does. */
export function useCalm(): boolean {
  const inField = useInField();
  const [pressed, setPressed] = useState(false);
  const busy = inField || pressed;
  const [calm, setCalm] = useState(!busy);
  // At once when she begins, and only a moment after she ends.
  if (busy && calm) setCalm(false);
  useEffect(() => {
    if (busy) return;
    const timer = window.setTimeout(() => setCalm(true), TAP);
    return () => window.clearTimeout(timer);
  }, [busy]);
  useEffect(() => {
    const down = () => setPressed(true);
    const up = () => setPressed(false);
    const ends = ['pointerup', 'pointercancel', 'contextmenu'];
    window.addEventListener('pointerdown', down, true);
    ends.forEach((name) => window.addEventListener(name, up, true));
    return () => {
      window.removeEventListener('pointerdown', down, true);
      ends.forEach((name) => window.removeEventListener(name, up, true));
    };
  }, []);
  return calm;
}

/** `more`: under the text, something to read before she decides. */
export function Question({ title, cake, text, more, yes, onYes, no, onNo, onClose }: {
  title: string;
  cake: Cake;
  text: ReactNode;
  more?: ReactNode;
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
      {more}
      <Button full onClick={onYes}>{yes}</Button>
      <Button full kind="outline" onClick={onNo}>{no}</Button>
    </Sheet>
  );
}
