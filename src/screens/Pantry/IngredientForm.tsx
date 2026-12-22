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
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useAccount, useSave, useWorkspace } from '../../data/store';
import { amountText, eur, unitPriceText, unitText } from '../../domain/format';
import { inPantry, plain } from '../../domain/search';
import type { Ingredient, Unit } from '../../domain/types';
import { compatible } from '../../domain/units';
import { ingredientDrawing, ingredientTint } from '../../drawings/choose';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { NumberField } from '../../ui/NumberField';
import { Sheet } from '../../ui/Sheet';
import styles from './IngredientForm.module.css';
import { IngredientPicture } from './IngredientPicture';
import {
  begin, bothChanged, change, chooseUnit, errorsOf, isOddPrice, isUnsaved, KEYS, kindOf, NOTHING, todayHere, typeAmount, valuesOf,
  withPackage, without, type Content, type Errors, type Typed,
} from './rules';
import { dropUnfinished, keepUnfinished, unfinishedOf } from './unfinished';

export interface IngredientFormProps {
  /**
   * What is filled in. With the `id` of an ingredient she has, that one is changed, and the
   * rest of `start` counts as typed by her.
   */
  start: Partial<Ingredient>;
  onSaved: (item: Ingredient) => void;
  /** `unsaved`: what she had typed and not saved. Given back as `start`, it is all there again. */
  onClose: (unsaved?: Partial<Ingredient>) => void;
  /** The cake whose recipe she is in. After a reload the form then waits for that recipe. */
  recipe?: string;
  /** For adding many: a second button saves, empties the form and keeps it open. */
  another?: boolean;
  /** Shows "Delete" at the end. */
  onDelete?: () => void;
  /** Why nothing can be changed now. She can only look. */
  locked?: string | false;
}

type Fields = 'name' | 'price' | 'amount' | 'note';

/** Questions she has answered on the way to saving. */
interface Answered { unit?: boolean; both?: boolean }

const UNITS: readonly (readonly [Unit, string])[] = [['g', 'g'], ['kg', 'kg'], ['ml', 'ml'], ['L', 'L'], ['piece', 'pieces']];
const PER: Record<Unit, string> = { g: 'kg', kg: 'kg', ml: 'litre', L: 'litre', piece: 'piece' };

export function IngredientForm({ start, onSaved, onClose, another, recipe, onDelete, locked }: IngredientFormProps) {
  const workspace = useWorkspace();
  const { account } = useAccount();
  const save = useSave();
  const [id, setId] = useState(() => start.id ?? crypto.randomUUID());
  const stored = workspace.ingredient(id);
  // What was left open the last time goes on, with what it knows about the other device.
  const [typed, setTyped] = useState(() => unfinishedOf(account.id, id)?.typed ?? begin(start, stored));
  /** Goes up each time the form is emptied for the next one. */
  const [round, setRound] = useState(0);
  /** The fields that may show what is wrong: she has left them, or tried to save. */
  const [left, setLeft] = useState<Partial<Record<Fields | 'unit', boolean>>>({ name: start.name !== undefined });
  const [question, setQuestion] = useState<{ about: 'unit' | 'both'; more: boolean; answered: Answered } | null>(null);
  const [wasDeleted] = useState(stored !== undefined && stored.deletedAt !== null);
  const labels = useId();
  const refs = {
    name: useRef<HTMLTextAreaElement>(null), price: useRef<HTMLInputElement>(null),
    amount: useRef<HTMLInputElement>(null), note: useRef<HTMLInputElement>(null),
  } satisfies Record<Fields, RefObject<HTMLElement | null>>;
  const units = useRef<HTMLFieldSetElement>(null);
  /** The amount as she typed it: "1.000" can be a thousand. */
  const amountTyped = useRef('');

  const content = valuesOf(typed, stored);
  const { name, price, amount, unit, note } = content;
  const errors = errorsOf(content);
  const shown = (field: keyof Errors) => (left[field] ? errors[field] : undefined);
  const unsaved = isUnsaved(typed, stored);
  /** Emptied for the next one, and she has typed nothing yet. */
  const untouched = round > 0 && !unsaved;
  const deleted = stored !== undefined && stored.deletedAt !== null;

  // With every letter, before the page can go away.
  useEffect(() => {
    if (locked) return;
    if (unsaved) keepUnfinished(account.id, { id, name: stored?.name ?? (typed.mine.name?.trim() || 'an ingredient'), typed, another: Boolean(another), recipe });
    else dropUnfinished(account.id, id);
  }, [typed, id, stored?.name, unsaved, locked, account.id, another, recipe]);

  const [first] = useState<Fields>(() => (name === '' ? 'name' : price !== null && amount === null ? 'amount' : 'price'));

  const set = (fields: Partial<Content>, wrong?: Typed['wrong']) => setTyped((now) => change(now, stored, fields, wrong));
  const leave = (field: Fields) => {
    if (field === 'name') setTyped((now) => withPackage(now, stored));
    // Passing through an empty field is no mistake yet.
    if (typed.mine[field] !== undefined || typed.wrong[field as 'price']) setLeft((now) => ({ ...now, [field]: true }));
  };

  const close = () => {
    if (locked) return onClose();
    dropUnfinished(account.id, id);
    if (!unsaved) return onClose();
    const kept = Object.fromEntries(Object.entries(typed.mine).filter(([, value]) => value !== null));
    onClose({ ...kept, ...(stored && { id }) } as Partial<Ingredient>);
  };

  /** Checks, asks what has to be asked, and saves. `more`: on to the next one. */
  const submit = (more: boolean, answered: Answered = {}, from = typed) => {
    if (untouched) {
      // The second tap of a double tap, or she is done.
      if (more) refs.name.current?.focus();
      else close();
      return;
    }
    // She may not have left the name yet.
    const now = withPackage(from, stored);
    const values = valuesOf(now, stored);
    const wrong = errorsOf(values);
    setTyped(now);
    setQuestion(null);
    const [bad] = (['name', 'price', 'amount'] as const).filter((field) => wrong[field]);
    if (bad || wrong.unit || values.unit === null) {
      setLeft({ name: true, price: true, amount: true, unit: true });
      if (bad) refs[bad].current?.focus();
      else askForUnit();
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
      ...values, id, price: values.price!, unit: values.unit, name: values.name.trim(), note: values.note.trim(),
      legacyId: stored?.legacyId ?? null, deletedAt: null,
    };
    if (!stored || KEYS.some((key) => item[key] !== stored[key])) {
      void save.ingredient(item);
      onSaved(item);
    }
    // Only now: the change itself is safe on the phone.
    dropUnfinished(account.id, id);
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

  /** While she is in the amount she stays there, with the units in sight and the keyboard open. */
  const askForUnit = () => {
    setLeft((now) => ({ ...now, unit: true }));
    if (document.activeElement !== refs.amount.current) units.current?.querySelector('input')?.focus();
  };

  /** The cakes that have it in a unit that can't become `next`, and those units. */
  const usesInOtherUnits = (ingredientId: string, next: Unit) => {
    const lines = workspace.cakes.map((cake) => cake.lines.filter((line) => line.ingredientId === ingredientId && !compatible(line.unit, next)));
    return { cakes: lines.filter((some) => some.length > 0).length, units: [...new Set(lines.flat().map((line) => unitText(line.unit)))] };
  };

  // The phone's "next" key goes to the next empty field. When all are filled it saves.
  const following = (field: Fields): Fields | undefined => {
    const order: Fields[] = ['name', 'price', 'amount', 'note'];
    const empty = {
      name: name.trim() === '', price: price === null, amount: amount === null || unit === null, note: !stored && note.trim() === '',
    };
    return order.slice(order.indexOf(field) + 1).find((other) => empty[other]);
  };
  const enter = (field: Fields) => {
    if (locked) return;
    if (field === 'amount' && errors.unit) return askForUnit();
    // The name may fill in the package, which is then not empty.
    const next = following(field);
    if (next) refs[next].current?.focus();
    else submit(Boolean(another));
  };
  const keys = (field: Fields) => ({
    readOnly: Boolean(locked),
    enterKeyHint: following(field) ? 'next' as const : 'done' as const,
    onBlur: () => leave(field),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      // Or the same key would also press the button that gets the focus back.
      event.preventDefault();
      enter(field);
    },
    'data-autofocus': !locked && field === first ? true : undefined,
  });

  const perUnit = unit && unitPriceText({ price: price ?? NaN, amount, unit })?.split('/')[0];
  const twin = left.name && name.trim() !== '' && inPantry(workspace.ingredients).find((item) => item.id !== id && plain(item.name) === plain(name));
  const uses = unit ? usesInOtherUnits(id, unit) : { cakes: 0, units: [] };
  const both = question?.about === 'both' && stored ? bothChanged(typed, stored) : [];

  return (
    <Sheet
      title={stored ? 'Edit ingredient' : 'Add ingredient'} open onClose={close}
      footer={locked ? <p className={styles.locked}>{locked}</p> : (
        <>
          <Button kind={another ? 'outline' : 'primary'} onMouseDown={(event) => event.preventDefault()} onClick={() => submit(false)}>
            Save
          </Button>
          {another && (
            <Button onMouseDown={(event) => event.preventDefault()} onClick={() => submit(true)}>Save and add another</Button>
          )}
        </>
      )}
    >
      <div className={styles.form}>
        <div role="status" className={styles.deleted}>
          {deleted && <p>{wasDeleted ? 'Not in your pantry.' : 'Deleted on another device.'} Save brings it back.</p>}
        </div>
        <div className={styles.named}>
          <span className={styles.tile} data-empty={name.trim() === '' || undefined}
            style={{ background: name.trim() === '' ? undefined : ingredientTint({ name }) }} aria-hidden="true">
            <IngredientPicture key={ingredientDrawing({ name })} name={name} />
          </span>
          <Field label="Name" error={shown('name')} hint={twin && `You already have ${twin.name}${twin.amount === null ? '' : `, ${unitPriceText(twin)}`}.`}>
            {(fieldId, describedBy) => (
              // Grows with a long name. A line break is the "next" key of a keyboard that doesn't say so.
              <textarea
                {...keys('name')} ref={refs.name} id={fieldId} rows={1} className={styles.name}
                aria-describedby={describedBy} aria-invalid={shown('name') ? true : undefined}
                autoComplete="off" autoCapitalize="sentences" spellCheck={false}
                value={name}
                onChange={(event) => {
                  const text = event.target.value;
                  set({ name: text.replace(/\s*\n\s*/g, ' ') });
                  if (text === `${name}\n`) {
                    set({ name });
                    enter('name');
                  }
                }}
              />
            )}
          </Field>
        </div>
        <div className={styles.pair}>
          <NumberField
            {...keys('price')} ref={refs.price} label="What did you pay?" format="price" unit="€" resetKey={round}
            value={price} error={shown('price')}
            onChange={(value, valid) => set({ price: value }, { price: !valid })}
          />
          <NumberField
            {...keys('amount')} ref={refs.amount} label="Package amount" unit={unit ? unitText(unit) : undefined} resetKey={round}
            value={amount} error={shown('amount')}
            // Comes just before `onChange`, which only tells the number.
            onInput={(event) => { amountTyped.current = event.currentTarget.value; }}
            onChange={(value, valid) => setTyped((now) => typeAmount(now, stored, value, valid, amountTyped.current))}
          />
        </div>
        <p id={`${labels}-result`} data-result role={shown('unit') ? 'alert' : undefined}
          className={shown('unit') ? `${styles.result} ${styles.ask}` : styles.result}
          style={{ background: perUnit && !shown('unit') ? ingredientTint({ name }) : undefined }}>
          {errors.unit ? <span>{errors.unit}</span>
            : perUnit && isOddPrice(content) ? <span><strong>{perUnit}</strong> per {PER[unit!]}. Is that right?</span>
              : <><span>Price per {unit ? PER[unit] : kindOf(name) === 'volume' ? 'litre' : 'kg'}</span><strong>{perUnit ?? '–'}</strong></>}
        </p>
        <fieldset ref={units} className={styles.units} disabled={Boolean(locked)} aria-describedby={`${labels}-result`}>
          <legend>Unit</legend>
          {UNITS.map(([value, text]) => (
            <label key={value}>
              <input
                type="radio" name={`${labels}-unit`} checked={unit === value}
                onChange={(event) => {
                  setTyped((now) => chooseUnit(now, stored, value));
                  // From the unit it was asked at, but never away from a field.
                  if (units.current?.contains(document.activeElement)) event.currentTarget.focus();
                }}
                // The keyboard stays where it is.
                onMouseDown={(event) => event.preventDefault()}
              />
              <span>{text}</span>
            </label>
          ))}
        </fieldset>
        <Field label="Shop or brand">
          {(fieldId) => (
            <input
              {...keys('note')} ref={refs.note} id={fieldId} type="text" list={`${labels}-shops`} autoComplete="off" autoCapitalize="words"
              spellCheck={false} value={note} onChange={(event) => set({ note: event.target.value })}
              onFocus={(event) => event.target.select()}
            />
          )}
        </Field>
        <datalist id={`${labels}-shops`}>
          {shopsOf(workspace.ingredients).map((shop) => <option key={shop} value={shop} />)}
        </datalist>
        {stored && (
          <Field label="Last checked">
            {(fieldId) => (
              <input id={fieldId} type="date" max={todayHere()} readOnly={Boolean(locked)} value={content.checkedOn ?? ''}
                onChange={(event) => set({ checkedOn: event.target.value || null })} />
            )}
          </Field>
        )}
        {onDelete && !locked && !deleted && (
          <Button kind="quiet" icon={Trash2} className={styles.remove} onClick={onDelete}>Delete</Button>
        )}
      </div>

      <Sheet
        title="Change the unit?" open={question?.about === 'unit'} onClose={() => setQuestion(null)}
      >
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

/** "0,99 €", or "0,99 €, 1 kg" when more than one thing differs. */
function told(keys: readonly (keyof Content)[], item: Content): string {
  const parts = [
    keys.includes('name') && item.name,
    keys.includes('price') && eur(item.price ?? 0),
    (keys.includes('amount') || keys.includes('unit')) && amountText(item.amount, item.unit ?? 'g'),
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
