// The costs that are filled in for a new cake: one line, and a panel to change them.
import { ChevronRight } from 'lucide-react';
import { useMemo, useRef, useState, type RefObject } from 'react';
import { useAccount, useConnection, useSave, useWorkspace } from '../../data/store';
import { eur, numberText } from '../../domain/format';
import type { Settings } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CardButton } from '../../ui/Card';
import { NumberField } from '../../ui/NumberField';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { onlyHere } from '../EditCake/RecipeRow';
import { isCost } from './costs';
import styles from './Settings.module.css';
import { bringBack, useBroughtBack, useFoundAgain, useKeeping } from './unsaved';

const COSTS = ['box', 'energy', 'delivery', 'markup'] as const;
type CostName = (typeof COSTS)[number];

const FIELDS: Record<CostName, { label: string; unit: string }> = {
  box: { label: 'Box', unit: '€' },
  energy: { label: 'Energy', unit: '€' },
  delivery: { label: 'Delivery', unit: '€' },
  markup: { label: 'Markup', unit: '%' },
};

/** What is in the panel. Null is a field without a number. `from`: her costs when she opened it. */
interface Typed { values: Partial<Record<CostName, number | null>>; from: Settings }

export function UsualCosts() {
  const { settings } = useWorkspace();
  const toast = useToast();
  const [open, setOpen] = useState<Typed | null>(null);
  useBroughtBack<Typed>('costs', setOpen);
  useFoundAgain('costs', (kept) => setOpen((old) => old ?? kept));
  return (
    <>
      <CardButton className={styles.line} onClick={() => setOpen({ values: {}, from: settings })}>
        <span>
          <span className={styles.title}>Your usual costs</span>{' '}
          <span className={styles.hint}>
            Box {eur(settings.box)}, energy {eur(settings.energy)}, delivery {eur(settings.delivery)}, markup {`${numberText(settings.markup)}\u00a0%`}
          </span>
        </span>
        <ChevronRight aria-hidden size={22} strokeWidth={1.9} />
      </CardButton>
      {open && (
        <CostsPanel
          start={open}
          onClose={(unsaved) => {
            setOpen(null);
            if (unsaved) toast({ text: 'Your new costs weren’t saved', undo: () => bringBack('costs', unsaved) });
          }}
        />
      )}
    </>
  );
}

function CostsPanel({ start, onClose }: { start: Typed; onClose: (unsaved?: Typed) => void }) {
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const { from } = start;
  const [values, setValues] = useState(start.values);
  const [shown, setShown] = useState<ReadonlySet<CostName>>(new Set());
  const saveButton = useRef<HTMLButtonElement>(null);
  const fields: Record<CostName, RefObject<HTMLInputElement | null>> = {
    box: useRef(null), energy: useRef(null), delivery: useRef(null), markup: useRef(null),
  };

  const valueOf = (name: CostName) => (name in values ? values[name]! : from[name]);
  const dirty = COSTS.some((name) => valueOf(name) !== from[name]);
  const readOnly = !canSave && notice !== null && !dirty;
  const giveUp = useKeeping('costs', useMemo(() => (dirty ? { values, from } : null), [dirty, values, from]));

  const submit = async () => {
    const wrong = COSTS.filter((name) => !isCost(valueOf(name)));
    if (wrong.length > 0) {
      setShown(new Set(wrong));
      fields[wrong[0]!].current?.focus();
      return;
    }
    if (!dirty) return onClose();
    const mine = { ...from, ...values } as Settings;
    const outcome = save.settings(mine, from);
    // Only now: the change itself is safe on the phone.
    giveUp();
    onClose();
    const { kind } = await outcome;
    // About anything else the app speaks itself.
    if (kind === 'refused' || kind === 'changed-elsewhere') return;
    toast({ text: kind === 'waiting' ? 'Kept on this phone' : 'Usual costs saved', undo: () => void save.settings(from, mine) });
  };

  return (
    <Sheet title="Your usual costs" open onClose={() => { giveUp(); onClose(dirty ? { values, from } : undefined); }}>
      <p className={styles.hint}>Used for new cakes. The ones you have keep theirs.</p>
      <div className={styles.fields}>
        {COSTS.map((name, index) => {
          const next = COSTS[index + 1];
          const { label, unit } = FIELDS[name];
          return (
            <NumberField
              key={name} ref={fields[name]}
              label={label} unit={unit} format={unit === '€' ? 'price' : 'number'} maxLength={10}
              value={valueOf(name)} readOnly={readOnly}
              enterKeyHint={next ? 'next' : 'done'}
              error={shown.has(name) && !isCost(valueOf(name)) && 'Enter 0 or more.'}
              onKeyDown={onlyHere}
              onChange={(value) => setValues((old) => ({ ...old, [name]: value }))}
              onEnter={() => (next ? fields[next].current?.focus() : void submit())}
              onBlur={({ relatedTarget }) => {
                // Save says it as well. A message now would move the button away under her finger.
                if (relatedTarget === null || relatedTarget !== saveButton.current) setShown((old) => new Set([...old, name]));
              }}
            />
          );
        })}
      </div>
      {readOnly ? <p className={styles.hint}>You’re offline. You can change them when you’re back online.</p>
        : <Button ref={saveButton} full onClick={submit}>Save</Button>}
    </Sheet>
  );
}
