// The form for a cake and its recipe. What she types is in `useRecipe`, on the phone with every
// letter, and nothing is sent before she presses Save (`useSaving`).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useAccount, useWorkspace } from '../../data/store';
import { canSave as complete, checkCake } from '../../domain/recipe';
import type { Cake, CakeType, Ingredient } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Field } from '../../ui/Field';
import { NumberField } from '../../ui/NumberField';
import { Page } from '../../ui/Page';
import { rowMoves, useRows } from '../../ui/rows';
import { useToast } from '../../ui/Toast';
import { useTyping } from '../../ui/typing';
import { useKeptText } from '../../ui/useKeptText';
import { useWide } from '../../ui/wide';
import { IngredientForm } from '../Pantry/IngredientForm';
import { useReopened } from '../Pantry/unfinished';
import { CakeCosts, COSTS, useCostFields } from './CakeCosts';
import {
  addLine, capital, NOT_A_NUMBER, orEmpty, putBack, removeLine, setLine, startUnit, typeFromName,
} from './editing';
import styles from './Editor.module.css';
import { IngredientSearch } from './IngredientSearch';
import { addedHere, noteAdded, searchOf } from './opening';
import { onlyHere, RecipeRow } from './RecipeRow';
import { Segments } from './Segments';
import { Totals } from './Totals';
import { useRecipe, type Start } from './useRecipe';
import { useSaving } from './useSaving';
import { WhichVersion } from './WhichVersion';

const TYPES: { value: CakeType; text: string }[] = [
  { value: 'cheesecake', text: 'Cheesecake' },
  { value: 'cake', text: 'Cake' },
  { value: 'dessert', text: 'Dessert' },
];

/** The parts of the form that show what is wrong with them. A row goes by its key. */
type Part = 'name' | 'lines' | keyof Cake | (string & {});

export function Editor({ start: opened, unsaved, onOpen }: {
  start: Start;
  /** Holds her version for as long as it isn't saved. */
  unsaved: RefObject<Cake | null>;
  onOpen: () => void;
}) {
  // It begins once.
  const [start] = useState(opened);
  useLayoutEffect(onOpen, []);
  const { ingredients, cakes, ingredient, costOf } = useWorkspace();
  const { canSave } = useAccount();
  const toast = useToast();
  const typing = useTyping();
  /** The costs stand beside the recipe, open, and what it comes to under them. */
  const wide = useWide();
  const editing = useRecipe(start);
  const { recipe: { cake, keys }, latest, change, dirty } = editing;
  const saving = useSaving(start, editing);
  const { busy, refused, question, here } = saving;
  const isNew = start.cake.version === 0;

  const [chosenType, setChosenType] = useState(!isNew || start.unsaved);
  /** The one row whose amount is open, and whether Enter there goes back to the search. */
  const [open, setOpen] = useState<{ key: string; toSearch: boolean } | null>(null);
  const [costsOpen, setCostsOpen] = useState(false);
  const [form, setForm] = useState<Partial<Ingredient> | null>(null);
  /** What she looks for, also after a reload. */
  const [query, setQuery] = useKeptText(searchOf(start.cake.id));
  /** She pressed Save with text left in the search. */
  const [asked, setAsked] = useState(false);
  /** The ingredients added from here, by id: one that the database refuses isn't in the pantry. */
  const [added, setAdded] = useState(addedHere);
  /** What she has left, or tried to save. */
  const [shown, setShown] = useState<ReadonlySet<Part>>(new Set());

  const nameField = useRef<HTMLInputElement>(null);
  const tinField = useRef<HTMLInputElement>(null);
  const hoursField = useRef<HTMLInputElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const amountField = useRef<HTMLInputElement>(null);
  const costFields = useCostFields();
  /** She is entering ingredients: from the search to a row and back, with the keyboard open all along. */
  const entering = useRef(false);
  /** A row is being added, so the search closes nothing when the focus passes through it. */
  const adding = useRef(false);
  /** The row whose ingredient she chooses in the search. */
  const filling = useRef<string | null>(null);
  useEffect(() => {
    if (start.unsaved && cake.lines.at(-1)?.amount === null) {
      // She was about to say how much of it.
      adding.current = true;
      entering.current = true;
      setOpen({ key: keys.at(-1)!, toSearch: true });
    } else if (start.toSearch) {
      searchField.current!.scrollIntoView({ block: 'center' });
      toSearch();
    } else if (isNew && !start.unsaved) nameField.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    unsaved.current = dirty ? cake : null;
    return () => { unsaved.current = null; };
  });

  /** What the database refused is only here. Noted with this visit, so that a reload has it too. */
  const homeless = added.filter(({ id }) => !ingredient(id) && cake.lines.some((line) => line.ingredientId === id));
  useEffect(() => { homeless.forEach(noteAdded); }, [homeless.map(({ id }) => id).join()]);
  // An ingredient she was adding when the app went away comes after its recipe.
  useReopened(cake.id, (start) => { if (!form) setForm(start); });

  const show = (part: Part) => setShown((now) => (now.has(part) ? now : new Set([...now, part])));
  const set = (fields: Partial<Cake>) => change((now) => ({ ...now, cake: { ...now.cake, ...fields } }));
  /** The search, or a row, loses the focus to `next`. */
  const leave = (next: EventTarget | null) => {
    entering.current = entering.current && next instanceof Element && next.closest('[data-row]') !== null;
  };

  const cost = useMemo(() => costOf(cake), [costOf, cake]);
  const errors = useMemo(() => checkCake(cake, ingredient), [cake, ingredient]);
  const errorOf = (part: 'name' | 'lines') => (shown.has(part) ? errors[part] : undefined);
  const otherErrors = Object.fromEntries(Object.entries(errors.other ?? {}).filter(([part]) => shown.has(part)));
  /** The row she is typing in has no amount for a moment. That doesn't make the price unknown. */
  const costsHold = ![...COSTS, 'labourHours' as const].some((part) => errors.other?.[part]);
  const suggested = costsHold && cost.lines.some(({ problem }) => problem === null)
    && cost.lines.every(({ problem }, index) => problem === null || (problem === 'no-amount' && keys[index] === open?.key))
    ? cost.suggestedPrice : null;

  // Rows

  const list = useRows<HTMLUListElement>(keys);
  const rowAt = (index: number) => document.querySelectorAll<HTMLElement>('[data-row]')[index]?.querySelector('button');
  const toSearch = () => searchField.current?.focus({ preventScroll: true });
  const openRow = (key: string) => {
    if (open?.key === key) amountField.current?.focus();
    else setOpen({ key, toSearch: entering.current });
  };
  const pick = (item: Ingredient) => {
    const line = { ingredientId: item.id, amount: null, unit: startUnit(item, cakes) };
    const row = filling.current;
    filling.current = null;
    adding.current = true;
    entering.current = true;
    setAsked(false);
    if (row !== null && latest.current.keys.includes(row)) {
      const before = latest.current.cake.lines[latest.current.keys.indexOf(row)]!;
      change((now) => setLine(now, row, { ...line, amount: before.amount, unit: before.amount === null ? line.unit : before.unit }));
      setOpen({ key: row, toSearch: true });
      return;
    }
    change((now) => addLine(now, line));
    setOpen({ key: latest.current.keys.at(-1)!, toSearch: true });
  };
  const doneWith = (key: string) => {
    const at = latest.current.keys.indexOf(key);
    const amount = latest.current.cake.lines[at]?.amount;
    if (!amount || amount < 0) {
      show(key);
      return;
    }
    // The search closes the row when it gets the focus.
    if (open?.toSearch) {
      toSearch();
      return;
    }
    flushSync(() => setOpen(null));
    rowAt(at)?.focus({ preventScroll: true });
  };
  const remove = (key: string, name: string) => {
    const at = latest.current.keys.indexOf(key);
    const removed = { key, line: latest.current.cake.lines[at]!, after: latest.current.keys[at - 1] ?? null, index: at };
    const goesOn = open?.toSearch;
    rowMoves(key);
    flushSync(() => {
      change((now) => removeLine(now, key));
      setOpen(null);
    });
    // On with the next ingredient, or to the row that takes its place for whoever uses a keyboard.
    if (goesOn) toSearch();
    else (rowAt(at) ?? rowAt(at - 1))?.focus({ preventScroll: true });
    toast({
      // The name last: that is the end that may be cut.
      text: `Removed ${name}`,
      about: cake.id,
      undo: () => {
        if (here.current) {
          rowMoves(key);
          change((now) => putBack(now, removed));
        }
        // She has left: her recipe opens again, with the row.
        else saving.takeBack(putBack(latest.current, removed).cake, latest.current.cake)();
      },
    });
  };

  const submit = () => {
    if (busy || !canSave) return;
    // What she has typed there may be an ingredient she means to add.
    const left = query.trim() !== '';
    setAsked(left);
    if (!complete(errors)) showErrors();
    else if (left) toSearch();
    else void saving.submit();
  };
  const showErrors = () => {
    setShown(new Set<Part>(['name', 'lines', ...keys, ...Object.keys(errors.other ?? {})]));
    const [row] = Object.keys(errors.rows).map(Number);
    const wrongCost = COSTS.find((part) => errors.other?.[part]);
    if (errors.name) nameField.current?.focus();
    else if (errors.other?.tinCm) tinField.current?.focus();
    else if (errors.other?.labourHours) hoursField.current?.focus();
    else if (row !== undefined) {
      if (ingredient(cake.lines[row]!.ingredientId ?? '')) openRow(keys[row]!);
      else rowAt(row)?.focus();
    } else if (errors.lines) toSearch();
    else if (wrongCost) {
      flushSync(() => setCostsOpen(true));
      costFields[wrongCost].current?.focus();
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || form || question) return;
    event.preventDefault();
    event.stopPropagation();
    submit();
  };

  const save = (
    <Button busy={busy && 'Saving…'} disabled={!canSave} aria-keyshortcuts="Control+Enter" onClick={submit}
      // The field she is in keeps the focus, so what it shows on leaving doesn't move the button.
      onMouseDown={(event) => event.preventDefault()}>
      {saving.again ? 'Try again' : 'Save'}
    </Button>
  );
  const totals = (
    <Totals
      ingredients={cost.ingredients} suggested={suggested} aside={wide} save={!wide && save}
      message={refused || (editing.kept ? undefined : 'This phone can’t keep your changes. Save before you close Fofa.')}
    />
  );

  return (
    <div onKeyDownCapture={onKeyDown}>
      <Page
        title={isNew ? 'New cake' : 'Edit recipe'}
        cancel={isNew ? '/' : `/cakes/${cake.id}`}
        onCancel={saving.cancel}
        pink
        edge
        wide={wide}
        actions={save}
      >
        <div className={styles.form}>
          <div className={styles.recipe}>
            <Card large className={styles.about}>
              <Field label="Cake" error={errorOf('name')}>
                {(fieldId, describedBy) => (
                  <input
                    ref={nameField} id={fieldId} type="text"
                    aria-describedby={describedBy} aria-invalid={errorOf('name') ? true : undefined}
                    autoComplete="off" autoCapitalize="sentences" spellCheck={false} enterKeyHint="next"
                    value={cake.name}
                    onChange={(event) => {
                      const name = event.target.value;
                      set({ name, ...(!chosenType && { type: typeFromName(name) ?? 'cake' }) });
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.nativeEvent.isComposing) tinField.current?.focus();
                    }}
                  />
                )}
              </Field>
              <Segments label="Type" options={TYPES} value={cake.type}
                onChange={(type) => { setChosenType(true); set({ type }); }} />
              <div className={styles.sizes}>
                <NumberField
                  ref={tinField} label="Tin size" unit="cm" enterKeyHint="next"
                  value={orEmpty(cake.tinCm)} error={otherErrors.tinCm}
                  onChange={(value, valid) => set({ tinCm: valid ? value : NOT_A_NUMBER })}
                  onEnter={() => hoursField.current?.focus()}
                  onBlur={() => show('tinCm')}
                />
                {/* Most of what a cake costs is her time, so it is asked here and not among the usual costs. */}
                <NumberField
                  ref={hoursField} label="Your hours" unit="h" enterKeyHint="next"
                  value={orEmpty(cake.labourHours)} error={otherErrors.labourHours}
                  onChange={(value) => set({ labourHours: value ?? NOT_A_NUMBER })}
                  onKeyDown={onlyHere}
                  onEnter={toSearch}
                  onBlur={() => show('labourHours')}
                />
              </div>
            </Card>

            <section aria-labelledby="ingredients" className={styles.ingredients}>
              <h2 id="ingredients">Ingredients</h2>
              {keys.length > 0 && (
                <ul ref={list} className={styles.rows} aria-label="Recipe">
                  {cake.lines.map((line, index) => {
                    const key = keys[index]!;
                    const item = line.ingredientId === null ? undefined : ingredient(line.ingredientId);
                    /** Added from here, and refused by the database. */
                    const refusedItem = homeless.find((one) => one.id === line.ingredientId);
                    const isOpen = open?.key === key;
                    return (
                      <RecipeRow
                        key={key} line={line} item={item ?? refusedItem} missing={refusedItem !== undefined} cost={cost.lines[index]!}
                        open={isOpen} next={isOpen && open.toSearch} amount={amountField}
                        error={shown.has(key) ? errors.rows[index] : undefined}
                        onOpen={() => openRow(key)}
                        onReady={() => { adding.current = false; }}
                        onChange={(fields) => change((now) => setLine(now, key, fields))}
                        onEnter={() => doneWith(key)}
                        onLeave={(next) => {
                          if (adding.current) return;
                          show(key);
                          if (next !== searchField.current) leave(next);
                        }}
                        onRemove={() => remove(key, (item ?? refusedItem)?.name ?? 'Unknown ingredient')}
                        onPantry={setForm}
                        onChoose={() => {
                          filling.current = key;
                          toSearch();
                        }}
                      />
                    );
                  })}
                </ul>
              )}
              <IngredientSearch
                ingredients={ingredients} cakes={cakes} lines={cake.lines} field={searchField}
                error={errorOf('lines')}
                // Only the first time: that she needn't leave for what the pantry doesn't have.
                hint={keys.length === 0 && ingredients.every(({ deletedAt }) => deletedAt !== null)
                  && 'Type a name, like “flour”. What isn’t in your pantry yet you add right here.'}
                query={query} onQuery={(text) => { setQuery(text); setAsked(false); }}
                asked={asked}
                onPick={pick}
                onAdd={(name) => setForm({ name: capital(name) })}
                onFocus={() => {
                  entering.current = true;
                  if (!adding.current) setOpen(null);
                }}
                onLeave={leave}
              />
            </section>
            {/* The bar with Save has scrolled away while an iPad's keyboard is open (seen.ts), and the costs with it. */}
            {wide && <div className={styles.save}>{save}</div>}
          </div>

          {/* A field she has been in stays open when the window gets narrower. */}
          <div className={styles.costs} onFocus={() => { if (wide) setCostsOpen(true); }}>
            <CakeCosts
              cake={cake} open={costsOpen || wide} always={wide} errors={otherErrors} fields={costFields}
              onToggle={() => setCostsOpen(!costsOpen)} onChange={set} onLeave={show}
            />
            {wide && totals}
          </div>
        </div>
      </Page>
      {!wide && totals}
      {/* Room to bring the search up to the top while the keyboard takes half of the screen. */}
      {typing && <div className={styles.room} />}
      {form && (
        <IngredientForm
          start={form}
          recipe={cake.id}
          onSaved={(item) => {
            setAdded([...added.filter(({ id }) => id !== item.id), item]);
            // One that was refused before, and is tried again, has its row already.
            if (!cake.lines.some((line) => line.ingredientId === item.id)) pick(item);
          }}
          onClose={(rest) => {
            const asked = form;
            setForm(null);
            // Only what she typed there, not the name that came along from the search.
            if (!rest || (rest.price === undefined && rest.note === undefined && rest.name === asked.name)) return;
            toast({
              text: `${rest.name?.trim() || asked.name || 'The ingredient'} wasn’t saved`,
              undo: () => { if (here.current) setForm(rest); },
            });
          }}
        />
      )}
      {question && (
        <WhichVersion
          mine={cake} theirs={question.theirs} onMine={saving.keepMine} onTheirs={saving.takeTheirs}
          onClose={saving.closeQuestion}
        />
      )}
    </div>
  );
}
