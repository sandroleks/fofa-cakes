// Her hourly rate, which changes the cost of every cake, and apart from it her usual costs, which
// are only filled in for new ones. One Save for both, in the top bar, as soon as there is something to save.
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type RefObject } from 'react';
import { useAccount, useConnection, useSave, useWorkspace } from '../../data/store';
import type { Effects } from '../../domain/effects';
import { effectsOfRate } from '../../domain/rate';
import type { Settings, ShownCake } from '../../domain/types';
import { Card } from '../../ui/Card';
import { navigate } from '../../ui/history';
import { NumberField } from '../../ui/NumberField';
import { useToast } from '../../ui/Toast';
import { onlyHere } from '../EditCake/RecipeRow';
import { PriceChanges } from '../Pantry/PriceChanges';
import styles from './Settings.module.css';

const COSTS = ['hourlyRate', 'box', 'energy', 'delivery', 'markup'] as const;
type CostName = (typeof COSTS)[number];

/** What she has typed so far. Null is a field without a number. */
interface Typed {
  values: Partial<Record<CostName, number | null>>;
  /** The costs as she saw them when she began. */
  from: Settings;
}

const FOR_NEW: { name: CostName; label: string; unit: string; price: boolean }[] = [
  { name: 'box', label: 'Box', unit: '€', price: true },
  { name: 'energy', label: 'Energy', unit: '€', price: true },
  { name: 'delivery', label: 'Delivery', unit: '€', price: true },
  { name: 'markup', label: 'Markup', unit: '%', price: false },
];

const isCost = (value: number | null) => value !== null && Number.isFinite(value) && value >= 0;

/** What she typed and left unsaved, once she wants it back. */
let broughtBack: Typed | null = null;

interface Changed {
  title: string;
  effects: Effects<ShownCake>;
  undo: () => void;
}

export type Costs = ReturnType<typeof useCosts>;

/** `saveButton` is the button that calls `submit`. */
export function useCosts(saveButton: RefObject<HTMLButtonElement | null>) {
  const { settings, cakes, ingredient } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const [typed, setTyped] = useState<Typed | null>(() => broughtBack);
  const [shown, setShown] = useState<ReadonlySet<CostName>>(new Set());
  const [resets, setResets] = useState(0);
  const [changed, setChanged] = useState<Changed | null>(null);
  const fields: Record<CostName, RefObject<HTMLInputElement | null>> = {
    hourlyRate: useRef(null), box: useRef(null), energy: useRef(null), delivery: useRef(null), markup: useRef(null),
  };

  // Until she types in it, a field follows what is stored, also when another device changes it.
  const valueOf = (name: CostName) => (typed && name in typed.values ? typed.values[name]! : settings[name]);
  const dirty = COSTS.some((name) => valueOf(name) !== settings[name]);
  // She can always finish what she began.
  const readOnly = !canSave && notice !== null && !dirty;

  // For leaving, which comes later than this drawing.
  const now = useRef({ typed, dirty });
  useLayoutEffect(() => { now.current = { typed, dirty }; });
  useEffect(() => { broughtBack = null; }, []);
  useLayoutEffect(() => () => {
    const { typed: last, dirty: unsaved } = now.current;
    // Signing out also ends this page, but stays at its address.
    if (!unsaved || window.location.pathname === '/settings') return;
    toast({
      text: 'Your new costs weren’t saved',
      undo: () => {
        broughtBack = last;
        navigate('/settings');
      },
    });
  }, [toast]);

  const submit = async () => {
    const wrong = COSTS.filter((name) => !isCost(valueOf(name)));
    if (wrong.length > 0) {
      setShown(new Set(wrong));
      fields[wrong[0]!].current?.focus();
      return;
    }
    if (!typed || !dirty) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const { from } = typed;
    const mine = { ...from, ...typed.values } as Settings;
    // Only what differs between the two is written. When another device changed the same, nothing
    // is written over, and the app asks her: here, and after Undo.
    const undo = () => void save.settings(from, mine);
    const effects = effectsOfRate(cakes, ingredient, settings.hourlyRate, mine.hourlyRate === from.hourlyRate ? settings.hourlyRate : mine.hourlyRate);
    const listed = effects.prices.length + effects.keeps.length > 0;
    const only = COSTS.filter((name) => from[name] !== mine[name]);
    const outcome = save.settings(mine, from);
    setTyped(null);
    setShown(new Set());
    setResets((count) => count + 1);
    if (listed) setChanged({ title: only.length === 1 ? 'Your hourly rate' : 'Your usual costs', effects, undo });
    const { kind } = await outcome;
    if (kind === 'refused') setChanged(null); // the question about it comes now
    else if (!listed) toast({ text: kind === 'waiting' ? 'Kept on this phone' : 'Usual costs saved', undo });
  };

  const field = (name: CostName) => ({
    ref: fields[name],
    value: valueOf(name),
    resetKey: resets,
    readOnly,
    // The list of new prices opens under the same press of Enter, which must not close it again.
    onKeyDown: onlyHere,
    onChange: (value: number | null) => setTyped((old) => ({ from: old?.from ?? settings, values: { ...old?.values, [name]: value } })),
    onBlur: ({ relatedTarget }: FocusEvent) => {
      // Save says it as well.
      if (relatedTarget !== null && relatedTarget === saveButton.current) return;
      if (!isCost(valueOf(name))) setShown((old) => new Set([...old, name]));
    },
  });
  const isWrong = (name: CostName) => shown.has(name) && !isCost(valueOf(name));

  return { dirty, submit, field, fields, isWrong, changed, closeChanges: () => setChanged(null) };
}

export function UsualCosts({ costs: { field, fields, isWrong, submit, changed, closeChanges } }: { costs: Costs }) {
  return (
    <>
      <Card large>
        <NumberField
          {...field('hourlyRate')}
          label="Your hourly rate" format="price" big unit="€" enterKeyHint="done" maxLength={10}
          hint="It changes the cost of every cake."
          error={isWrong('hourlyRate') && 'Enter a rate like 12,00.'}
          onEnter={submit}
        />
      </Card>
      <Card large className={styles.costs}>
        <div>
          <h2>Your usual costs</h2>
          <p className={styles.hint}>Used for new cakes. The ones you have keep theirs.</p>
        </div>
        <div className={styles.fields}>
          {FOR_NEW.map(({ name, label, unit, price }, index) => {
            const next = FOR_NEW[index + 1]?.name;
            return (
              <NumberField
                key={name} {...field(name)}
                label={label} unit={unit} format={price ? 'price' : 'number'} maxLength={10}
                enterKeyHint={next ? 'next' : 'done'}
                error={isWrong(name) && 'Enter 0 or more.'}
                onEnter={() => (next ? fields[next].current?.focus() : void submit())}
              />
            );
          })}
        </div>
      </Card>
      {changed && (
        <PriceChanges
          name={changed.title} effects={changed.effects} onClose={closeChanges}
          onUndo={() => { closeChanges(); changed.undo(); }}
        />
      )}
    </>
  );
}
