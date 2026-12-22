// Adds an ingredient, or changes one, in a panel of its own.
//
//   {adding && (
//     <IngredientForm start={{ name: 'farinha' }} onSaved={(item) => addRow(item)} onClose={() => setAdding(false)} />
//   )}
//
// `onSaved` comes with `onClose` right after it, both inside her tap. The ingredient is in
// `useWorkspace()` by the next drawing, saved or still on its way; if it is refused, the
// shell tells her. When the panel closes the focus goes back to what opened it: to put it
// elsewhere, do so in an effect of what `onSaved` adds.
import { Trash2 } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useSave, useWorkspace } from '../../data/store';
import { amountText, eur, unitPriceText, unitText } from '../../domain/format';
import { packageIn, usualUnit } from '../../domain/package';
import type { Ingredient, Unit } from '../../domain/types';
import { compatible } from '../../domain/units';
import { ingredientDrawing, ingredientTint } from '../../drawings/choose';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { NumberField } from '../../ui/NumberField';
import { Sheet } from '../../ui/Sheet';
import styles from './IngredientForm.module.css';
import { IngredientPicture } from './IngredientPicture';

export interface IngredientFormProps {
  /**
   * What is filled in. With the `id` of an ingredient she has, that one is changed, and the
   * rest of `start` counts as typed by her.
   */
  start: Partial<Ingredient>;
  onSaved: (item: Ingredient) => void;
  /** `unsaved`: what she had typed and not saved. Given back as `start`, it is all there again. */
  onClose: (unsaved?: Partial<Ingredient>) => void;
  /** For adding many: a second button saves, empties the form and keeps it open. */
  another?: boolean;
  /** Shows "Delete" at the end. */
  onDelete?: () => void;
  /** Why nothing can be changed now. She can only look. */
  locked?: string | false;
}

/** What she can change. */
type Content = Pick<Ingredient, 'name' | 'amount' | 'unit' | 'note' | 'checkedOn'> & { price: number | null };
type Fields = 'name' | 'price' | 'amount' | 'note';

const KEYS = ['name', 'price', 'amount', 'unit', 'note', 'checkedOn'] as const satisfies (keyof Content)[];

/** What isn't sold by weight. */
const KIND: Partial<Record<ReturnType<typeof ingredientDrawing>, 'volume' | 'count'>> = {
  milk: 'volume', cream: 'volume', oil: 'volume', eggs: 'count', box: 'count',
};

const UNITS: readonly (readonly [Unit, string])[] = [['g', 'g'], ['kg', 'kg'], ['ml', 'ml'], ['L', 'L'], ['piece', 'pieces']];
const PER: Record<Unit, string> = { g: 'kg', kg: 'kg', ml: 'litre', L: 'litre', piece: 'piece' };

/** Today on her phone, as YYYY-MM-DD. */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** What she typed, on top of what is stored. */
interface Typed {
  /** Only the fields she has changed: the others follow what is stored, also when another device changes it. */
  mine: Partial<Content>;
  /** What was stored in those fields when she began to change them. */
  before: Partial<Content>;
  /** Text that isn't a number. */
  wrong: { price?: boolean; amount?: boolean };
  /** The package comes from the name, so a better name may change it. */
  fromName: boolean;
}

const NOTHING: Typed = { mine: {}, before: {}, wrong: {}, fromName: false };

function begin(start: Partial<Ingredient>, stored: Ingredient | undefined): Typed {
  const typed = KEYS.filter((key) => start[key] !== undefined && start[key] !== stored?.[key]);
  const mine = Object.fromEntries(typed.map((key) => [key, start[key]])) as Partial<Content>;
  return withPackage({ ...NOTHING, mine, before: pick(stored, typed) }, stored);
}

/** Takes the package from the name, unless she has filled it in. */
function withPackage(typed: Typed, stored: Ingredient | undefined): Typed {
  const { mine, before, wrong, fromName } = typed;
  const amount = mine.amount === undefined ? stored?.amount ?? null : mine.amount;
  const free = fromName || (amount === null && mine.unit === undefined && !wrong.amount);
  const found = free && mine.name !== undefined ? packageIn(mine.name) : null;
  if (!found) return typed;
  return { mine: { ...mine, ...found }, before: { amount: stored?.amount, unit: stored?.unit, ...before }, wrong, fromName: true };
}

export function IngredientForm({ start, onSaved, onClose, another, onDelete, locked }: IngredientFormProps) {
  const workspace = useWorkspace();
  const save = useSave();
  const [id, setId] = useState(() => start.id ?? crypto.randomUUID());
  const stored = workspace.ingredient(id);
  const [typed, setTyped] = useState(() => begin(start, stored));
  /** Goes up each time the form is emptied for the next one. */
  const [round, setRound] = useState(0);
  /** The fields that may show what is wrong: she has left them, or tried to save. */
  const [left, setLeft] = useState<Partial<Record<Fields, boolean>>>({});
  const [question, setQuestion] = useState<{ about: 'unit' | 'both'; more: boolean; answered: Answered } | null>(null);
  const shops = useId();
  const refs = {
    name: useRef<HTMLInputElement>(null), price: useRef<HTMLInputElement>(null),
    amount: useRef<HTMLInputElement>(null), note: useRef<HTMLInputElement>(null),
  } satisfies Record<Fields, RefObject<HTMLInputElement | null>>;

  const content = valuesOf(typed, stored);
  const { name, price, amount, unit, note } = content;
  const errors = errorsOf(content);
  const shown = (field: keyof typeof errors) => (left[field] ? errors[field] : undefined);
  const changed = KEYS.some((key) => typed.mine[key] !== undefined && typed.mine[key] !== stored?.[key]) || typed.wrong.price || typed.wrong.amount;
  /** The shop alone, kept from the one before, is nothing to lose. */
  const unsaved = stored ? changed : name.trim() !== '' || price !== null || amount !== null || typed.wrong.price || typed.wrong.amount;

  const [first] = useState<Fields>(() => (name === '' ? 'name' : price !== null && amount === null ? 'amount' : 'price'));
  const focusFirst = (field: Fields) => field === first || undefined;

  const change = (fields: Partial<Content>, wrong: Typed['wrong'] = {}) => setTyped((now) => ({
    mine: { ...now.mine, ...fields },
    before: { ...pick(stored, Object.keys(fields) as (keyof Content)[]), ...now.before },
    wrong: { ...now.wrong, ...wrong },
    fromName: now.fromName && !('amount' in fields || 'unit' in fields),
  }));
  const leave = (field: Fields) => {
    if (field === 'name') setTyped((now) => withPackage(now, stored));
    // Passing through an empty field is no mistake yet.
    if (field !== 'note' && (typed.mine[field] !== undefined || typed.wrong[field as 'price'])) {
      setLeft((now) => ({ ...now, [field]: true }));
    }
  };

  const close = () => {
    if (!unsaved || locked) return onClose();
    const kept = Object.fromEntries(Object.entries(typed.mine).filter(([, value]) => value !== null));
    onClose({ ...kept, ...(stored && { id }) } as Partial<Ingredient>);
  };

  /** Checks, asks what has to be asked, and saves. `more`: on to the next one. */
  const submit = (more: boolean, answered: Answered = {}, from = typed) => {
    // She may not have left the name yet.
    const now = withPackage(from, stored);
    const values = valuesOf(now, stored);
    const wrong = errorsOf(values);
    setTyped(now);
    setQuestion(null);
    const [bad] = (['name', 'price', 'amount'] as const).filter((field) => wrong[field]);
    if (bad) {
      setLeft({ name: true, price: true, amount: true });
      refs[bad].current?.focus();
      return;
    }
    if (stored && !answered.both && bothChanged(now, stored).length > 0) {
      setQuestion({ about: 'both', more, answered });
      return;
    }
    if (stored && !answered.unit && usesInOtherUnits(id, values.unit).cakes > 0 && !compatible(stored.unit, values.unit)) {
      setQuestion({ about: 'unit', more, answered });
      return;
    }
    const item: Ingredient = {
      ...values, id, price: values.price!, name: values.name.trim(), note: values.note.trim(),
      legacyId: stored?.legacyId ?? null, deletedAt: null,
    };
    if (!stored || stored.deletedAt !== null || KEYS.some((key) => item[key] !== stored[key])) {
      void save.ingredient(item);
      onSaved(item);
    }
    if (!more) {
      onClose();
      return;
    }
    // First, because leaving a field marks it as left. The next one is often from the same shop.
    refs.name.current?.focus();
    setId(crypto.randomUUID());
    setTyped({ ...NOTHING, mine: { note: item.note } });
    setLeft({});
    setRound(round + 1);
  };

  /** The cakes that have it in a unit that can't become `next`, and those units. */
  const usesInOtherUnits = (ingredientId: string, next: Unit) => {
    const lines = workspace.cakes.map((cake) => cake.lines.filter((line) => line.ingredientId === ingredientId && !compatible(line.unit, next)));
    return { cakes: lines.filter((some) => some.length > 0).length, units: [...new Set(lines.flat().map((line) => unitText(line.unit)))] };
  };

  // The phone's "next" key goes to the next empty field. When all are filled it saves.
  const following = (field: Fields): Fields | undefined => {
    const order: Fields[] = ['name', 'price', 'amount', 'note'];
    const empty = { name: name.trim() === '', price: price === null, amount: amount === null, note: !stored && note.trim() === '' };
    return order.slice(order.indexOf(field) + 1).find((other) => empty[other]);
  };
  const enter = (field: Fields) => {
    if (locked) return;
    // The name may fill in the package, which is then not empty.
    const next = following(field);
    if (next) refs[next].current?.focus();
    else submit(Boolean(another));
  };
  const keys = (field: Fields) => ({
    ref: refs[field],
    readOnly: Boolean(locked),
    enterKeyHint: following(field) ? 'next' as const : 'done' as const,
    onBlur: () => leave(field),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      // Or the same key would also press the button that gets the focus back.
      event.preventDefault();
      enter(field);
    },
    'data-autofocus': locked ? undefined : focusFirst(field),
  });
  const perUnit = unitPriceText({ price: price ?? NaN, amount, unit });
  const uses = usesInOtherUnits(id, unit);
  const both = question?.about === 'both' && stored ? bothChanged(typed, stored) : [];

  return (
    <Sheet title={stored ? 'Edit ingredient' : 'Add ingredient'} open onClose={close}>
      <div className={styles.form}>
        <div className={styles.named}>
          <span className={styles.tile} style={{ background: name.trim() === '' ? undefined : ingredientTint({ name }) }} aria-hidden="true">
            {name.trim() !== '' && <IngredientPicture key={ingredientDrawing({ name })} name={name} />}
          </span>
          <Field label="Name" error={shown('name')}>
            {(fieldId, describedBy) => (
              <input
                {...keys('name')} id={fieldId} aria-describedby={describedBy} aria-invalid={shown('name') ? true : undefined}
                type="text" autoComplete="off" autoCapitalize="sentences" spellCheck={false}
                value={name} onChange={(event) => change({ name: event.target.value })}
              />
            )}
          </Field>
        </div>
        <div className={styles.pair}>
          <NumberField
            {...keys('price')} label="What did you pay?" format="price" unit="€" resetKey={round}
            value={price} error={shown('price')}
            onChange={(value, valid) => change({ price: value }, { price: !valid })}
          />
          <NumberField
            {...keys('amount')} label="Package amount" unit={unitText(unit)} resetKey={round}
            value={amount} error={shown('amount')}
            onChange={(value, valid) => change({ amount: value }, { amount: !valid })}
          />
        </div>
        <fieldset className={styles.units} disabled={Boolean(locked)}>
          <legend>Unit</legend>
          {UNITS.map(([value, text]) => (
            <label key={value}>
              <input
                type="radio" name={`${shops}-unit`} checked={unit === value} onChange={() => change({ unit: value })}
                // The keyboard stays where it is.
                onMouseDown={(event) => event.preventDefault()}
              />
              <span>{text}</span>
            </label>
          ))}
        </fieldset>
        <p className={styles.result} style={{ background: perUnit === null ? undefined : ingredientTint({ name }) }}>
          <span>Price per {PER[unit]}</span>
          <strong>{perUnit === null ? '–' : perUnit.split('/')[0]}</strong>
        </p>
        <Field label="Shop or brand">
          {(fieldId) => (
            <input
              {...keys('note')} id={fieldId} type="text" list={shops} autoComplete="off" autoCapitalize="words" spellCheck={false}
              value={note} onChange={(event) => change({ note: event.target.value })}
              onFocus={(event) => event.target.select()}
            />
          )}
        </Field>
        <datalist id={shops}>
          {shopsOf(workspace.ingredients).map((shop) => <option key={shop} value={shop} />)}
        </datalist>
        {stored && (
          <Field label="Last checked">
            {(fieldId) => (
              <input id={fieldId} type="date" max={today()} readOnly={Boolean(locked)} value={content.checkedOn ?? ''}
                onChange={(event) => change({ checkedOn: event.target.value || null })} />
            )}
          </Field>
        )}
        {onDelete && !locked && (
          <Button kind="quiet" icon={Trash2} className={styles.remove} onClick={onDelete}>Delete</Button>
        )}
      </div>
      <div className={styles.actions}>
        {locked ? <p>{locked}</p> : (
          <>
            <Button kind={another ? 'outline' : 'primary'} full={!another} onMouseDown={(event) => event.preventDefault()}
              onClick={() => submit(false)}>
              Save
            </Button>
            {another && (
              <Button onMouseDown={(event) => event.preventDefault()} onClick={() => submit(true)}>Save and add another</Button>
            )}
          </>
        )}
      </div>

      <Sheet title="Change the unit?" open={question?.about === 'unit'} onClose={() => setQuestion(null)}>
        <p>
          {uses.cakes === 1 ? '1 cake uses' : `${uses.cakes} cakes use`} this in {uses.units.join(' and ')}.{' '}
          {uses.cakes === 1 ? 'Its amount' : 'Their amounts'} will need checking.
        </p>
        <div className={styles.answers}>
          <Button full onClick={() => submit(question!.more, { ...question!.answered, unit: true })}>Change it</Button>
          <Button kind="outline" full onClick={() => setQuestion(null)}>Go back</Button>
        </div>
      </Sheet>
      <Sheet title="Which one is right?" open={both.length > 0} onClose={() => setQuestion(null)}>
        <p>{stored?.name} was also changed on another device.</p>
        <div className={styles.answers}>
          <Button full onClick={() => submit(question!.more, { ...question!.answered, both: true })}>
            {`Mine: ${told(both, content)}`}
          </Button>
          <Button kind="outline" full onClick={() => submit(question!.more, { ...question!.answered, both: true }, without(typed, both))}>
            {`Other device: ${told(both, stored!)}`}
          </Button>
        </div>
      </Sheet>
    </Sheet>
  );
}

interface Answered { unit?: boolean; both?: boolean }

function valuesOf({ mine }: Typed, stored: Ingredient | undefined): Content {
  const merged = { name: '', price: null, amount: null, note: '', ...pick(stored, KEYS), ...mine };
  const unit = mine.unit ?? stored?.unit ?? usualUnit(KIND[ingredientDrawing({ name: merged.name })] ?? 'weight', merged.amount);
  // A new price has been checked today, unless she says otherwise.
  const priced = !stored || (['price', 'amount', 'unit'] as const).some((key) => mine[key] !== undefined && mine[key] !== stored[key]);
  return { ...merged, unit, checkedOn: mine.checkedOn !== undefined ? mine.checkedOn : priced ? today() : stored.checkedOn };
}

/** Text that isn't a number has given null. */
function errorsOf({ name, price, amount }: Content): Partial<Record<'name' | 'price' | 'amount', string>> {
  return {
    name: name.trim() === '' ? 'Enter a name.' : undefined,
    price: price === null || price < 0 ? 'Enter what you paid.' : undefined,
    amount: amount === null || amount <= 0 ? 'Enter the package amount.' : undefined,
  };
}

function pick(item: Ingredient | undefined, keys: readonly (keyof Content)[]): Partial<Content> {
  return item ? Object.fromEntries(keys.map((key) => [key, item[key]])) : {};
}

/** What she changed and another device changed too, to something else, while the form was open. */
function bothChanged({ mine, before }: Typed, stored: Ingredient): (keyof Content)[] {
  return KEYS.filter((key) => key !== 'checkedOn' && mine[key] !== undefined && mine[key] !== stored[key]
    && before[key] !== undefined && before[key] !== stored[key]);
}

function without(typed: Typed, keys: (keyof Content)[]): Typed {
  const mine = { ...typed.mine };
  keys.forEach((key) => delete mine[key]);
  return { ...typed, mine };
}

/** "0,99 €", or "0,99 €, 1 kg" when more than one thing differs. */
function told(keys: (keyof Content)[], item: Content): string {
  const parts = [
    keys.includes('name') && item.name,
    keys.includes('price') && eur(item.price ?? 0),
    (keys.includes('amount') || keys.includes('unit')) && amountText(item.amount, item.unit),
    keys.includes('note') && (item.note || 'no shop'),
  ];
  return parts.filter(Boolean).join(', ');
}

/** The shops she has typed, the most used first. */
function shopsOf(items: readonly Ingredient[]): string[] {
  const count = new Map<string, number>();
  items.forEach(({ note, deletedAt }) => {
    if (note !== '' && deletedAt === null) count.set(note, (count.get(note) ?? 0) + 1);
  });
  return [...count].sort((a, b) => b[1] - a[1]).map(([shop]) => shop);
}
