// How a screen uses prices: the field, Undo, and both questions, without any design.
// The browser tests run on it, so what the report says about using the hooks is true.
import { useLayoutEffect, useRef, useState } from 'react';
import { usePriceQuestions, useSave, useTyping } from '../../../src/data/store';
import type { ShownCake } from '../../../src/domain/types';
import { NumberField } from '../../../src/ui/NumberField';

export function PriceField({ cake }: { cake: ShownCake }) {
  const save = useSave();
  const typing = useTyping();
  /** What she types, and the cake as it was when she began. */
  const [typed, setTyped] = useState<{ from: ShownCake; price: number | null } | null>(null);
  /** False when this phone can't keep what she types. */
  const [kept, setKept] = useState(true);
  const [saved, setSaved] = useState<{ cake: ShownCake; before: number | null } | null>(null);

  const finish = async () => {
    if (!typed) return;
    const { from, price } = typed;
    setTyped(null);
    setKept(true);
    if (price === from.myPrice) typing.drop(from.id);
    else {
      const result = await save.price(from, price);
      if (result.kind === 'saved') setSaved({ cake: result.cake!, before: from.myPrice });
    }
  };
  // Going to another page of Fofa is leaving the field. Closing Fofa isn't: then this never runs.
  const leave = useRef(finish);
  useLayoutEffect(() => { leave.current = finish; });
  useLayoutEffect(() => () => void leave.current(), []);
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <NumberField
        label="Her price" value={typed ? typed.price : cake.myPrice}
        onChange={(price) => {
          const from = typed?.from ?? cake;
          setTyped({ from, price });
          setKept(typing.keep(from, price));
        }}
        // Going to another app also blurs, and then the field still is the active element.
        onBlur={(event) => { if (document.activeElement !== event.target) void finish(); }}
      />
      {!kept && <p>Keep Fofa open until you’re done.</p>}
      {saved && (
        <button type="button" onClick={() => { setSaved(null); void save.price(saved.cake, saved.before); }}>Undo price</button>
      )}
    </form>
  );
}

export function PriceQuestions() {
  const save = useSave();
  const typing = useTyping();
  const [question] = usePriceQuestions();
  const [left] = typing.left;
  if (question) {
    const { mine, theirs } = question;
    return (
      <div role="group" aria-label="Which price">
        <button type="button" onClick={() => void save.keepMine(mine, theirs)}>My price: {mine.myPrice ?? 'suggested'}</button>
        <button type="button" onClick={() => void save.giveUp(mine)}>Other device: {theirs ? theirs.myPrice ?? 'suggested' : 'deleted'}</button>
      </div>
    );
  }
  return left && (
    <div role="group" aria-label="Not finished">
      <button type="button" onClick={() => void save.price(left.cake, left.price)}>Use {left.price} for {left.cake.name}</button>
      <button type="button" onClick={() => typing.drop(left.cake.id)}>Leave it</button>
    </div>
  );
}
