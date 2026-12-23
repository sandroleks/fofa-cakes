// Her hourly rate, apart from her other costs: it changes the cost of every cake she has.
import { useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type RefObject } from 'react';
import { useAccount, useConnection, useSave, useWorkspace } from '../../data/store';
import type { Effects } from '../../domain/effects';
import { effectsOfRate } from '../../domain/rate';
import type { Settings, ShownCake } from '../../domain/types';
import { Card } from '../../ui/Card';
import { NumberField } from '../../ui/NumberField';
import { useToast } from '../../ui/Toast';
import { onlyHere } from '../EditCake/RecipeRow';
import { PriceChanges } from '../Pantry/PriceChanges';
import { isCost } from './costs';
import { bringBack, useBroughtBack, useFoundAgain, useKeeping } from './unsaved';

/** Null is a field without a number. `from`: her costs as she saw them when she began. */
interface Typed { rate: number | null; from: Settings }

export type Rate = ReturnType<typeof useRate>;

/** `saveButton` is the button that calls `submit`: in the top bar, as soon as there is something to save. */
export function useRate(saveButton: RefObject<HTMLButtonElement | null>) {
  const { settings, cakes, ingredient } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<Typed | null>(null);
  /** She has left the field, or tried to save. */
  const [shown, setShown] = useState(false);
  const [resets, setResets] = useState(0);
  const [changed, setChanged] = useState<{ effects: Effects<ShownCake>; undo: () => void } | null>(null);
  /** What is in the field came back, so it says that it isn't saved. */
  const [cameBack, setCameBack] = useState(false);
  const takeBack = (back: Typed) => {
    setTyped(back);
    setCameBack(true);
  };
  useBroughtBack<Typed>('rate', takeBack);
  useFoundAgain('rate', ({ values, from }) => { if (!typed) takeBack({ rate: values.hourlyRate ?? null, from }); });

  // Until she types, the field follows what is stored, also when another device changes it.
  const value = typed ? typed.rate : settings.hourlyRate;
  const dirty = value !== settings.hourlyRate;
  if (cameBack && !dirty) setCameBack(false);

  const giveUp = useKeeping('rate', useMemo(() => (typed && dirty ? { values: { hourlyRate: typed.rate }, from: typed.from } : null), [typed, dirty]));

  const now = useRef({ typed, dirty, giveUp });
  useLayoutEffect(() => { now.current = { typed, dirty, giveUp }; });
  useLayoutEffect(() => () => {
    const { typed: last, dirty: unsaved, giveUp: drop } = now.current;
    // Signing out also ends this page, but stays at its address.
    if (!unsaved || window.location.pathname === '/settings') return;
    drop();
    toast({ text: 'Your new hourly rate wasn’t saved', undo: () => bringBack('rate', last) });
  }, [toast]);

  const submit = async () => {
    if (!isCost(value)) {
      setShown(true);
      field.current?.focus();
      return;
    }
    if (!typed || !dirty) return;
    field.current?.blur();
    const { from } = typed;
    const mine = { ...from, hourlyRate: value };
    // When another device changed the rate too, nothing is written over, and the app asks her:
    // here, and after Undo.
    const undo = () => void save.settings(from, mine);
    const effects = effectsOfRate(cakes, ingredient, settings.hourlyRate, value);
    const listed = effects.prices.length + effects.keeps.length > 0;
    const outcome = save.settings(mine, from);
    setTyped(null);
    setShown(false);
    setResets((count) => count + 1);
    if (listed) setChanged({ effects, undo });
    const { kind } = await outcome;
    if (kind === 'refused') setChanged(null); // the question about it comes now
    else if (!listed) toast({ text: kind === 'waiting' ? 'Kept on this phone' : 'Hourly rate saved', undo });
  };

  return {
    dirty, submit, changed,
    closeChanges: () => setChanged(null),
    field: {
      ref: field, value, resetKey: resets,
      // She can always finish what she began.
      readOnly: !canSave && notice !== null && !dirty,
      hint: cameBack ? 'Not saved yet' : 'It changes the cost of every cake.',
      error: shown && !isCost(value) && 'Enter a rate like 12,00.',
      // The list of new prices opens under the same press of Enter, which must not close it again.
      onKeyDown: onlyHere,
      onChange: (rate: number | null) => setTyped((old) => ({ from: old?.from ?? settings, rate })),
      onBlur: ({ relatedTarget }: FocusEvent) => {
        // Save says it as well.
        if (relatedTarget === null || relatedTarget !== saveButton.current) setShown(true);
      },
    },
  };
}

export function HourlyRate({ rate: { field, submit, changed, closeChanges } }: { rate: Rate }) {
  return (
    <Card large>
      <NumberField
        {...field}
        label="Your hourly rate" format="price" big unit="€" enterKeyHint="done" maxLength={10}
        onEnter={submit}
      />
      {changed && (
        <PriceChanges
          name="Your hourly rate" effects={changed.effects} onClose={closeChanges}
          onUndo={() => { closeChanges(); changed.undo(); }}
        />
      )}
    </Card>
  );
}
