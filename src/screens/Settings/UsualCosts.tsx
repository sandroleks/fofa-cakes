// Her usual costs. The hourly rate stands apart: it changes the cost of every cake, while the
// others are only filled in for new ones.
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import { useAccount, useConnection, useSave, useWorkspace } from '../../data/store';
import type { Effects } from '../../domain/effects';
import { effectsOfRate } from '../../domain/rate';
import type { Settings, ShownCake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { navigate } from '../../ui/history';
import { NumberField } from '../../ui/NumberField';
import { useToast } from '../../ui/Toast';
import { PriceChanges } from '../Pantry/PriceChanges';
import styles from './Settings.module.css';

const COSTS = ['hourlyRate', 'box', 'energy', 'delivery', 'markup'] as const;
type CostName = (typeof COSTS)[number];
/** What she has typed. Null is a field without a number. */
type Typed = Partial<Record<CostName, number | null>>;

const FOR_NEW: { name: CostName; label: string; unit: string; price: boolean }[] = [
  { name: 'box', label: 'Box', unit: '€', price: true },
  { name: 'energy', label: 'Energy', unit: '€', price: true },
  { name: 'delivery', label: 'Delivery', unit: '€', price: true },
  { name: 'markup', label: 'Markup', unit: '%', price: false },
];

const isCost = (value: number | null) => value !== null && Number.isFinite(value) && value >= 0;

/** What she typed and left unsaved, once she wants it back. */
let broughtBack: Typed | null = null;

export function UsualCosts() {
  const { settings, cakes, ingredient } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const [typed, setTyped] = useState<Typed>(() => broughtBack ?? {});
  const [shown, setShown] = useState<ReadonlySet<CostName>>(new Set());
  const [resets, setResets] = useState(0);
  const [changed, setChanged] = useState<{ before: Settings; next: Settings; title: string; effects: Effects<ShownCake> } | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const fields = {
    hourlyRate: useRef<HTMLInputElement>(null), box: useRef<HTMLInputElement>(null), energy: useRef<HTMLInputElement>(null),
    delivery: useRef<HTMLInputElement>(null), markup: useRef<HTMLInputElement>(null),
  };

  const valueOf = (name: CostName) => (name in typed ? typed[name]! : settings[name]);
  const dirty = COSTS.some((name) => valueOf(name) !== settings[name]);
  // She can always finish what she began.
  const readOnly = !canSave && notice !== null && !dirty;

  // For what comes later than this drawing: Undo, and leaving.
  const now = useRef({ settings, typed, dirty });
  useLayoutEffect(() => { now.current = { settings, typed, dirty }; });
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

  const undo = (before: Settings, next: Settings) => {
    // Only what this change was about, and only while it is still what she saved.
    const { settings: latest } = now.current;
    const mine = COSTS.filter((name) => before[name] !== next[name]);
    if (mine.some((name) => latest[name] !== next[name])) {
      toast({ text: 'Your costs were changed again, so nothing was undone.', tone: 'problem' });
      return;
    }
    void save.settings({ ...latest, ...Object.fromEntries(mine.map((name) => [name, before[name]])) });
  };

  const submit = () => {
    const wrong = COSTS.filter((name) => !isCost(valueOf(name)));
    if (wrong.length > 0) {
      setShown(new Set(wrong));
      fields[wrong[0]!].current?.focus();
      return;
    }
    if (!dirty) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const before = settings;
    const next = { ...settings, ...typed } as Settings;
    const effects = effectsOfRate(cakes, ingredient, before.hourlyRate, next.hourlyRate);
    void save.settings(next);
    setTyped({});
    setShown(new Set());
    setResets((count) => count + 1);
    const only = COSTS.filter((name) => before[name] !== next[name]);
    const title = only.length === 1 && only[0] === 'hourlyRate' ? 'Your hourly rate' : 'Your usual costs';
    if (effects.prices.length + effects.keeps.length > 0) setChanged({ before, next, title, effects });
    else toast({ text: 'Usual costs saved', undo: () => undo(before, next) });
  };

  const field = (name: CostName) => ({
    ref: fields[name],
    value: valueOf(name),
    resetKey: resets,
    readOnly,
    onChange: (value: number | null) => setTyped((old) => ({ ...old, [name]: value })),
    onBlur: ({ relatedTarget }: FocusEvent) => {
      // Save says it as well. A message now would move the button away under her finger.
      if (relatedTarget !== null && relatedTarget === saveButton.current) return;
      if (!isCost(valueOf(name))) setShown((old) => new Set([...old, name]));
    },
  });
  const isWrong = (name: CostName) => shown.has(name) && !isCost(valueOf(name));

  return (
    <Card large className={styles.costs}>
      <h2>Your usual costs</h2>
      <NumberField
        {...field('hourlyRate')}
        label="Your hourly rate" format="price" big unit="€" enterKeyHint="done" maxLength={10}
        hint="It changes the cost of every cake."
        error={isWrong('hourlyRate') && 'Enter a rate like 12,00.'}
        onEnter={submit}
      />
      <div className={styles.forNew}>
        <h3>For new cakes</h3>
        <p>The cakes you have keep their own.</p>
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
              onEnter={() => (next ? fields[next].current?.focus() : submit())}
            />
          );
        })}
      </div>
      <Button ref={saveButton} full disabled={!dirty} onClick={submit}>Save</Button>
      {changed && (
        <PriceChanges
          name={changed.title}
          effects={changed.effects}
          onClose={() => setChanged(null)}
          onUndo={() => { setChanged(null); undo(changed.before, changed.next); }}
        />
      )}
    </Card>
  );
}
