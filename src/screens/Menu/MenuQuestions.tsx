// What only she can answer about the menu: which text counts when two devices changed it, or
// whether a cake that was deleted there comes back. One after the other; they also come back
// after a restart.
import { useState } from 'react';
import { useMenuQuestions, useSave, type MenuQuestion } from '../../data/store';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { useCalm } from '../Cake/PriceQuestions';
import { Texts } from './Texts';
import type { MenuText } from './useMenuChange';

/** `wait`: another panel is open, and she is asked when it is closed. */
export function MenuQuestions({ wait }: { wait: boolean }) {
  const [question] = useMenuQuestions();
  // Never in the middle of a tap, which would then miss what she tapped.
  const calm = useCalm();
  const key = question && !wait ? question.id : null;
  const [asking, setAsking] = useState<string | null>(null);
  if (asking !== key && (key === null || calm)) setAsking(key);
  return key !== null && asking === key ? <Question key={key} question={question!} /> : null;
}

function Question({ question: { mine, theirs, fields, byHer } }: { question: MenuQuestion }) {
  const save = useSave();
  const toast = useToast();
  const keepMine = () => void save.keepMine(mine, theirs);
  const giveUp = () => {
    void save.giveUp(mine);
    // Also when she only closed the panel: her text isn't lost without a word.
    if (theirs) toast({ text: 'Kept the other device’s version', about: theirs.id, undo: () => void save.menu(theirs, fields) });
  };
  const yours = <Texts title="Yours" text={fields} />;
  const buttons = (no: string, yes: string) => (
    <>
      <Button kind="quiet" onClick={giveUp}>{no}</Button>
      <Button onClick={keepMine}>{yes}</Button>
    </>
  );
  if (!theirs) {
    return (
      <Sheet
        title={byHer ? `You deleted ${mine.name}` : `${mine.name} was deleted on another device`} open onClose={giveUp}
        footer={buttons('Leave it deleted', 'Bring it back')}
      >
        <p>You can bring it back with your change.</p>
        {yours}
      </Sheet>
    );
  }
  const other = Object.fromEntries(Object.keys(fields).map((key) => [key, theirs[key as keyof MenuText]]));
  return (
    <Sheet title="Which one is right?" open onClose={giveUp} footer={buttons('Use the other', 'Use mine')}>
      <p>{theirs.name} was also changed on another device.</p>
      {yours}
      <Texts title="The other device" text={other} />
    </Sheet>
  );
}
