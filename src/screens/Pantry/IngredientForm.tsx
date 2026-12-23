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
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'wouter';
import { dropForm, keepForm, knownForm } from '../../data/forms';
import { useAccount, useSave, useWorkspace, type SaveOutcome } from '../../data/store';
import { unitPriceText, unitText } from '../../domain/format';
import { together } from '../../domain/package';
import { inPantry, plain } from '../../domain/search';
import type { Ingredient, Unit } from '../../domain/types';
import { compatible } from '../../domain/units';
import { Button } from '../../ui/Button';
import { ignoreDoubleTap } from '../../ui/doubleTap';
import { Field } from '../../ui/Field';
import { useGrowing } from '../../ui/growing';
import { NumberField } from '../../ui/NumberField';
import { Sheet } from '../../ui/Sheet';
import { UnitPicker } from '../../ui/UnitPicker';
import styles from './IngredientForm.module.css';
import {
  asChangeOf, begin, begunFrom, change, chooseUnit, errorsOf, isOddPrice, isUnsaved, isUnseen, KEYS, NOTHING, see, todayHere, typeAmount, valuesOf,
  withPackage, type Content, type Errors, type FormStart, type Typed,
} from './rules';
import { holdForm } from './unfinished';

export interface IngredientFormProps {
  /**
   * What is filled in. With the `id` of an ingredient she has, that one is changed, and the
   * rest of `start` counts as typed by her.
   */
  start: FormStart;
  /** `outcome`: what becomes of it. For `refused` the app has told her, or asked, already. */
  onSaved: (item: Ingredient, outcome: Promise<SaveOutcome>) => void;
  /** `unsaved`: what she had typed and not saved. Given back as `start`, it is all there again. */
  onClose: (unsaved?: FormStart) => void;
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

const UNITS: readonly { value: Unit; text: string; short?: string }[] = [
  { value: 'g', text: 'g' }, { value: 'kg', text: 'kg' }, { value: 'ml', text: 'ml' }, { value: 'L', text: 'L' },
  { value: 'piece', text: 'pieces', short: 'pc' },
];
const PER: Record<Unit, string> = { g: 'kg', kg: 'kg', ml: 'litre', L: 'litre', piece: 'piece' };

export function IngredientForm({ start, onSaved, onClose, another, recipe, onDelete, locked }: IngredientFormProps) {
  const workspace = useWorkspace();
  const { account } = useAccount();
  const save = useSave();
  const [id, setId] = useState(() => start.id ?? crypto.randomUUID());
  const stored = workspace.ingredient(id);
  // What was left open the last time goes on, with what it knows about the other device. Text that
  // wasn't a number isn't kept, so its field is empty now.
  const [reopened, setReopened] = useState(() => {
    const kept = knownForm(account.id, id);
    return kept ? { typed: withPackage({ ...kept.typed, wrong: {} }, stored), name: kept.name } : null;
  });
  const [typed, setTyped] = useState<Typed>(() => reopened?.typed ?? begin(start, stored));
  /** False when this phone can't keep what she types. */
  const [kept, setKept] = useState(true);
  const [location] = useLocation();
  /** Goes up each time the form is emptied for the next one. */
  const [round, setRound] = useState(0);
  /** The fields that may show what is wrong: she has left them, or tried to save. */
  const [left, setLeft] = useState<Partial<Record<Fields | 'unit', boolean>>>({});
  const [question, setQuestion] = useState<{ more: boolean } | null>(null);
  const [wasDeleted] = useState(stored !== undefined && stored.deletedAt !== null);
  const labels = useId();
  const refs = {
    name: useRef<HTMLTextAreaElement>(null), price: useRef<HTMLInputElement>(null),
    amount: useRef<HTMLInputElement>(null), note: useRef<HTMLInputElement>(null),
  } satisfies Record<Fields, RefObject<HTMLElement | null>>;
  const picker = useRef<HTMLSelectElement>(null);
  /** The list was opened for her, because the unit was missing. Once she has chosen she goes on. */
  const asking = useRef(false);
  /** She has gone on to change the one she has. */
  const [instead, setInstead] = useState(false);
  /** The amount as she typed it: "1.000" can be a thousand. */
  const amountTyped = useRef('');

  const content = valuesOf(typed, stored);
  const { name, price, amount, unit, note } = content;
  const errors = errorsOf(content);
  useGrowing(refs.name, name);
  const shown = (field: keyof Errors) => (left[field] ? errors[field] : undefined);
  const unsaved = isUnsaved(typed, stored);
  /** Emptied for the next one, and she has typed nothing yet. */
  const untouched = round > 0 && !unsaved && !stored;
  const deleted = stored !== undefined && stored.deletedAt !== null;

  // With every letter, before the page can go away.
  useEffect(() => {
    // As it was reopened it is there already.
    if (locked || typed === reopened?.typed) return;
    if (unsaved) {
      const { wrong: _wrong, ...content } = typed;
      const name = stored?.name ?? (typed.mine.name?.trim() || 'an ingredient');
      void keepForm(account.id, { id, name, typed: content, another: Boolean(another), recipe }).then(setKept);
    } else void dropForm(account.id, id);
  }, [typed, id, stored?.name, unsaved, locked, account.id, another, recipe]);

  // The browser puts the field in use in the middle when the keyboard opens. Name, price, package
  // and the price per kilo belong together, so they come back into sight if they all fit.
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const together = () => {
      const [top, line] = [form.current, form.current?.querySelector('[data-result]')];
      const body = top?.closest<HTMLElement>('[data-body]');
      // Where the panel fills the screen it scrolls itself, and nothing has shrunk (seen.ts).
      if (!top || !body || body.closest('[data-over]') || !line || document.activeElement === refs.note.current || !top.contains(document.activeElement)) return;
      if (line.getBoundingClientRect().bottom - top.getBoundingClientRect().top <= body.clientHeight) body.scrollTo({ top: 0 });
    };
    let timer = 0;
    const onResize = () => {
      requestAnimationFrame(() => requestAnimationFrame(together));
      window.clearTimeout(timer);
      timer = window.setTimeout(together, 150);
    };
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);
  useEffect(() => holdForm(account.id, id), [account.id, id]);

  const [first] = useState<Fields>(() => (name === '' ? 'name' : price !== null && amount === null ? 'amount' : 'price'));

  const set = (fields: Partial<Content>, wrong?: Typed['wrong']) => setTyped((now) => change(now, stored, fields, wrong));
  const leave = (field: Fields) => {
    if (field === 'name') setTyped((now) => withPackage(now, stored));
    // Passing through an empty field is no mistake yet.
    if (typed.mine[field] !== undefined || typed.wrong[field as 'price']) setLeft((now) => ({ ...now, [field]: true }));
  };

  /** Adding many: not when she has gone on to change one she has. */
  const adding = Boolean(another) && !stored;
  const close = () => {
    if (locked) return onClose();
    void dropForm(account.id, id);
    if (!unsaved) return onClose();
    const kept = Object.fromEntries(Object.entries(typed.mine).filter(([, value]) => value !== null));
    onClose({ ...kept, ...(stored && { id }), fromName: typed.fromName } as FormStart);
  };

  /** She has this one already: on with that, and with what she paid. */
  const changeInstead = (item: Ingredient) => {
    void dropForm(account.id, id);
    // First, because leaving a field marks it as left.
    refs.price.current?.focus();
    flushSync(() => {
      setId(item.id);
      setInstead(true);
      setTyped(asChangeOf(typed, item));
      setLeft({});
      setReopened(null);
      // The numbers are written anew.
      setRound(round + 1);
    });
    refs.price.current?.select();
  };

  /** Checks, and saves. `more`: on to the next one. `sure`: she knows what a new unit does. */
  const submit = (more: boolean, sure = false) => {
    if (untouched) {
      // The second tap of a double tap, or she is done.
      if (more) refs.name.current?.focus();
      else close();
      return;
    }
    // She may not have left the name yet.
    const now = withPackage(typed, stored);
    const values = valuesOf(now, stored);
    const wrong = errorsOf(values);
    flushSync(() => setTyped(now));
    setQuestion(null);
    const [bad] = (['name', 'price', 'amount'] as const).filter((field) => wrong[field]);
    // A package from the name is never saved before she has been there.
    if (!bad && isUnseen(now)) {
      refs.amount.current?.focus();
      ignoreDoubleTap();
      return;
    }
    if (bad || wrong.unit || values.unit === null) {
      setLeft({ name: true, price: true, amount: true, unit: true });
      if (bad) refs[bad].current?.focus();
      else askForUnit();
      return;
    }
    if (stored && !sure && usesInOtherUnits(id, values.unit).cakes > 0 && !compatible(stored.unit, values.unit)) {
      setQuestion({ more });
      return;
    }
    const item: Ingredient = {
      ...values, id, price: values.price!, unit: values.unit, name: values.name.trim(), note: values.note.trim(),
      legacyId: stored?.legacyId ?? null, deletedAt: null,
    };
    const from = begunFrom(now, stored);
    // If another device changed the same thing meanwhile, the app asks. One that was meant to be new
    // still goes where it was wanted, such as into a recipe, also when nothing about it has changed.
    if (!from || instead || KEYS.some((key) => item[key] !== from[key])) onSaved(item, save.ingredient(item, from));
    // Only now: the change itself is safe on the phone.
    void dropForm(account.id, id);
    if (!more) {
      onClose();
      return;
    }
    // First, because leaving a field marks it as left. The next one is often from the same shop.
    refs.name.current?.focus();
    setId(crypto.randomUUID());
    setTyped({ ...NOTHING, mine: { note: item.note } });
    setLeft({});
    setReopened(null);
    setRound(round + 1);
  };

  /** Opens the list for her. She was on her way on, and after choosing she goes there. */
  const askForUnit = () => {
    setLeft((now) => ({ ...now, unit: true }));
    asking.current = true;
    picker.current?.focus();
    try {
      picker.current?.showPicker();
    } catch {
      // An older browser: it has the focus, and is one tap away.
    }
  };
  const pickUnit = (next: Unit) => {
    setTyped((now) => chooseUnit(now, stored, next));
    if (asking.current && !stored && note.trim() === '') refs.note.current?.focus();
    asking.current = false;
  };

  /** The cakes that have it in a unit that can't become `next`, and those units. */
  const usesInOtherUnits = (ingredientId: string, next: Unit) => {
    const lines = workspace.cakes.map((cake) => cake.lines.filter((line) => line.ingredientId === ingredientId && !compatible(line.unit, next)));
    return { cakes: lines.filter((some) => some.length > 0).length, units: [...new Set(lines.flat().map((line) => unitText(line.unit)))] };
  };

  // The phone's "next" key goes to the next empty field, and to a package that comes from the name:
  // one more press confirms it. When all are filled it saves.
  const following = (field: Fields): Fields | undefined => {
    const order: Fields[] = ['name', 'price', 'amount', 'note'];
    const empty = {
      name: name.trim() === '', price: price === null, note: !stored && note.trim() === '',
      amount: amount === null || unit === null || typed.fromName?.amount === true,
    };
    return order.slice(order.indexOf(field) + 1).find((other) => empty[other]);
  };
  const enter = (field: Fields) => {
    if (locked) return;
    if (field === 'amount' && errors.unit) return askForUnit();
    // The name may fill in the package, which is then not empty.
    const next = following(field);
    if (next) refs[next].current?.focus();
    else submit(adding);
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

  /** In the pantry, the recipe she was in: the ingredient still goes there. */
  const goesTo = recipe !== undefined && location === '/pantry'
    ? ` to ${workspace.cakes.find((cake) => cake.id === recipe)?.name ?? 'a new cake'}` : '';
  const perUnit = unit && unitPriceText({ price: price ?? NaN, amount, unit })?.split('/')[0];
  const twin = (left.name || start.name !== undefined) && name.trim() !== '' && inPantry(workspace.ingredients).find((item) => item.id !== id && plain(item.name) === plain(name));
  const hinting = !stored && name === '' && !shown('name');
  const uses = unit ? usesInOtherUnits(id, unit) : { cakes: 0, units: [] };

  return (
    <Sheet
      title={stored ? 'Edit ingredient' : 'Add ingredient'} open onClose={close}
      footer={locked ? <p className={styles.locked}>{locked}</p> : (
        <>
          <Button kind={adding ? 'quiet' : 'primary'} onMouseDown={(event) => event.preventDefault()} onClick={() => submit(false)}>
            Save
          </Button>
          {adding && (
            <Button onMouseDown={(event) => event.preventDefault()} onClick={() => submit(true)}>Save and add another</Button>
          )}
        </>
      )}
    >
      <div ref={form} className={styles.form}>
        {reopened && <p className={styles.reopened}>You were {stored ? 'changing' : 'adding'} {together(reopened.name)}{goesTo}.</p>}
        <div role="status" className={styles.notice}>
          {!kept && <p>This phone can’t keep what you type. Save before you close Fofa.</p>}
          {deleted && <p>{wasDeleted ? 'Not in your pantry.' : 'Deleted on another device.'} Save brings it back.</p>}
        </div>
        <div className={styles.named}>
          {/* Not "Name": an iPhone would offer her own. */}
          <Field label="Ingredient" error={shown('name')}>
            {(fieldId, describedBy) => (
              // Grows with a long name. A line break is the "next" key of a keyboard that doesn't say so.
              <textarea
                {...keys('name')} ref={refs.name} id={fieldId} rows={1} className={styles.what}
                aria-describedby={[describedBy, (hinting || twin) && `${labels}-hint`].filter(Boolean).join(' ') || undefined} aria-invalid={shown('name') ? true : undefined}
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
          {/* For a new one it has its place all the time, so that nothing moves. */}
          {(twin || (!stored && !shown('name'))) && (
            <div id={`${labels}-hint`} className={styles.below}>
              {twin ? (
                <p>
                  You already have {together(twin.name)}{twin.amount === null ? '' : `, ${unitPriceText(twin)}`}.{' '}
                  {!stored && !locked && <button type="button" className={styles.instead} onClick={() => changeInstead(twin)}>Change it</button>}
                </p>
              ) : <p className={hinting ? styles.hint : `${styles.hint} ${styles.gone}`}>End with the size, like “Farinha 1 kg”.</p>}
            </div>
          )}
        </div>
        <div className={styles.pair}>
          <NumberField
            {...keys('price')} ref={refs.price} label="What did you pay?" format="price" unit="€" resetKey={round}
            value={price} error={shown('price')}
            onChange={(value, valid) => set({ price: value }, { price: !valid })}
          />
          <div className={styles.package} onFocus={() => setTyped(see)}>
            <NumberField
              {...keys('amount')} ref={refs.amount} label="Package" resetKey={round}
              value={amount} error={shown('amount')}
              // Comes just before `onChange`, which only tells the number.
              onInput={(event) => { amountTyped.current = event.currentTarget.value; }}
              onChange={(value, valid) => setTyped((now) => typeAmount(now, stored, value, valid, amountTyped.current))}
            />
            <div className={styles.picker}>
              <UnitPicker
                ref={picker} label="Unit" options={UNITS} value={unit} ask={errors.unit !== undefined} disabled={Boolean(locked)}
                describedBy={`${labels}-line`} onChange={pickUnit}
              />
            </div>
          </div>
        </div>
        <p id={`${labels}-line`} data-result role={shown('unit') ? 'alert' : undefined}
          className={shown('unit') ? `${styles.line} ${styles.wrong}` : styles.line}>
          {errors.unit}
          {perUnit && <><strong>{perUnit}</strong> per {PER[unit!]}{isOddPrice(content) && '. Is that right?'}</>}
        </p>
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
          <Button kind="quiet" className={styles.quiet} onClick={onDelete}>Delete</Button>
        )}
      </div>

      <Sheet
        title="Change the unit?" open={question !== null} onClose={() => setQuestion(null)}
        footer={(
          <>
            <Button kind="quiet" onClick={() => setQuestion(null)}>Go back</Button>
            <Button onClick={() => submit(question!.more, true)}>Change it</Button>
          </>
        )}
      >
        <p className={styles.question}>
          {uses.cakes === 1 ? '1 cake uses' : `${uses.cakes} cakes use`} this in {uses.units.join(' and ')}.{' '}
          {uses.cakes === 1 ? 'Its amount' : 'Their amounts'} will need checking.
        </p>
      </Sheet>
    </Sheet>
  );
}

/** The shops she has typed, the most used first. */
function shopsOf(items: readonly Ingredient[]): string[] {
  const count = new Map<string, number>();
  items.forEach(({ note, deletedAt }) => {
    if (note !== '' && deletedAt === null) count.set(note, (count.get(note) ?? 0) + 1);
  });
  return [...count].sort((a, b) => b[1] - a[1]).map(([shop]) => shop);
}
