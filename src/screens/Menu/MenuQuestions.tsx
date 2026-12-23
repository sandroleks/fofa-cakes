// What only she can answer about the menu: which text counts when two devices changed it, or
// whether a cake that was deleted there comes back. One after the other; they also come back
// after a restart.
import { useState } from 'react';
import { useMenuQuestions, useSave, type MenuQuestion } from '../../data/store';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { Question, useCalm } from '../Cake/PriceQuestions';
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
  return key !== null && asking === key ? <Asked key={key} question={question!} /> : null;
}

function Asked({ question: { mine, theirs, fields, byHer } }: { question: MenuQuestion }) {
  const save = useSave();
  const toast = useToast();
  const keepMine = () => void save.keepMine(mine, theirs);
  const giveUp = () => {
    void save.giveUp(mine);
    // Also when she only closed the panel: her text isn't lost without a word.
    if (theirs) toast({ text: 'Kept the other device’s version', about: theirs.id, undo: () => void save.menu(theirs, fields) });
  };
  if (!theirs) {
    const { onMenu, ...texts } = fields;
    const [withText, withSwitch] = [Object.keys(texts).length > 0, onMenu !== undefined];
    return (
      <Question
        title={byHer ? 'You deleted this cake' : 'This cake was deleted on another device'}
        cake={mine}
        text={(
          <>
            You can bring <b>{mine.name}</b> back{withText && ' with your text'}{withText && withSwitch && ','}
            {withSwitch && (onMenu ? ' and put it on the menu' : ' and take it off the menu')}.
          </>
        )}
        more={withText && <Texts text={texts} />}
        yes="Bring it back" onYes={keepMine} no="Leave it deleted" onNo={giveUp} onClose={giveUp}
      />
    );
  }
  const other = Object.fromEntries(Object.keys(fields).map((key) => [key, theirs[key as keyof MenuText]]));
  return (
    <Sheet
      title="Which one is right?" open onClose={giveUp}
      footer={(
        <>
          <Button kind="quiet" onClick={giveUp}>Use the other</Button>
          <Button onClick={keepMine}>Use mine</Button>
        </>
      )}
    >
      <p>{theirs.name} was also changed on another device.</p>
      <Texts title="Yours" text={fields} />
      <Texts title="The other device" text={other} />
    </Sheet>
  );
}
