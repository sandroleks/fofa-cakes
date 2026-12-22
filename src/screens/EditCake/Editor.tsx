// The form for a cake and its recipe. Everything she types is in `edited`, a draft is kept with
// every change, and nothing is sent before she presses Save.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  useAccount, useSave, useSaveState, useWorkspace, type SaveOutcome, type SaveProblem,
} from '../../data/store';
import { canSave as complete, checkCake, sameCake } from '../../domain/recipe';
import type { Cake, CakeType, Ingredient, ShownCake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { navigate, useBack } from '../../ui/history';
import { NumberField } from '../../ui/NumberField';
import { Page } from '../../ui/Page';
import { useToast } from '../../ui/Toast';
import { useTyping } from '../../ui/typing';
import { IngredientForm } from '../Pantry/IngredientForm';
import { useReopened } from '../Pantry/unfinished';
import { CakeCosts, COSTS, useCostFields } from './CakeCosts';
import {
  addLine, NOT_A_NUMBER, orEmpty, putBack, recipeOf, removeLine, setLine, startUnit, typeFromName, type Recipe,
} from './editing';
import styles from './Editor.module.css';
import { IngredientSearch } from './IngredientSearch';
import { cameFrom, reopen } from './opening';
import { onlyHere, RecipeRow } from './RecipeRow';
import { Totals } from './Totals';
import { useDraft } from './useDraft';
import { WhichVersion } from './WhichVersion';

const TYPES: { value: CakeType; text: string }[] = [
  { value: 'cheesecake', text: 'Cheesecake' },
  { value: 'cake', text: 'Cake' },
  { value: 'dessert', text: 'Dessert' },
];

/** What the editor opens with. */
export interface Start {
  cake: ShownCake;
  /** What to compare with: the stored cake, or an empty new one. */
  base: Cake;
  /** The draft it goes on from, by its name in drafts.ts. */
  source: string;
  /** It holds changes of hers that aren't saved. */
  unsaved: boolean;
  /** The change of hers it was made from, when that one failed. */
  failed?: string;
}

/** The parts of the form that show what is wrong with them. A row goes by its key. */
type Part = 'name' | 'lines' | keyof Cake | (string & {});

type Question = Extract<SaveProblem, { kind: 'changed-elsewhere' }>;

export function Editor({ start }: { start: Start }) {
  const workspace = useWorkspace();
  const { ingredients, cakes, settings, ingredient, costOf } = workspace;
  const { canSave } = useAccount();
  const { tryNow } = useSaveState();
  const save = useSave();
  const toast = useToast();
  const draft = useDraft();
  const typing = useTyping();

  const isNew = start.cake.version === 0;
  const [edited, setEdited] = useState<Recipe | null>(() => (start.unsaved ? recipeOf(start.cake) : null));
  const [base, setBase] = useState(start.base);
  const id = edited?.cake.id ?? start.cake.id;
  const stored = cakes.find((cake) => cake.id === id);
  /** Until she changes something the page follows what is stored, also when another device changes it. */
  const [followed, setFollowed] = useState<ShownCake>(stored ?? start.cake);
  if (stored && stored !== followed) setFollowed(stored);
  const untouched = useMemo(() => recipeOf(followed), [followed]);
  const recipe = edited ?? untouched;
  const { cake, keys } = recipe;
  const dirty = edited !== null && !sameCake(cake, base);

  const [source] = useState(start.source);
  const [chosenType, setChosenType] = useState(!isNew || start.unsaved);
  /** The one row whose amount is open, and whether it has just come from the search. */
  const [open, setOpen] = useState<{ key: string; picked: boolean } | null>(null);
  const [costsOpen, setCostsOpen] = useState(false);
  const [form, setForm] = useState<Partial<Ingredient> | null>(null);
  /** What she has left, or tried to save. */
  const [shown, setShown] = useState<ReadonlySet<Part>>(new Set());
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState('');
  /** A save without an answer: the cake as it waits on this phone. */
  const [waiting, setWaiting] = useState<ShownCake | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);

  const nameField = useRef<HTMLInputElement>(null);
  const tinField = useRef<HTMLInputElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const amountField = useRef<HTMLInputElement>(null);
  const costFields = useCostFields();
  /** A row is being added, so the search closes nothing when the focus passes through it. */
  const adding = useRef(false);
  /** The row whose ingredient she chooses in the search. */
  const filling = useRef<string | null>(null);
  /** The change of hers that failed, by its mark. It is also kept elsewhere until she saves or gives up. */
  const failed = useRef(start.failed);
  const here = useRef(true);
  /** The newest version, also for what comes later than this drawing. */
  const latest = useRef(recipe);
  useLayoutEffect(() => { latest.current = recipe; });
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);
  // What she took back with Undo is a draft again.
  useEffect(() => { if (start.unsaved) draft.keep(start.cake, source); }, []);
  // An ingredient she was adding when the app went away comes after its recipe.
  useReopened(id, setForm);
  useEffect(() => { if (isNew && !start.unsaved) nameField.current?.focus({ preventScroll: true }); }, []);

  const show = (part: Part) => setShown((now) => (now.has(part) ? now : new Set([...now, part])));

  /** Every change of hers goes through here. */
  const change = (make: (now: Recipe) => Recipe) => {
    const next = make(latest.current);
    if (next === latest.current) return;
    if (edited === null) setBase(latest.current.cake);
    latest.current = next;
    setEdited(next);
    draft.keep(next.cake, source);
  };
  const set = (fields: Partial<Cake>) => change((now) => ({ ...now, cake: { ...now.cake, ...fields } }));
  /** Later saves go on from this one. Her fields stay as they are. */
  const goOnFrom = ({ version, after }: ShownCake) => {
    const { after: _old, ...rest } = latest.current.cake;
    const next = { ...latest.current, cake: { ...rest, version, ...(after !== undefined && { after }) } };
    latest.current = next;
    setEdited(next);
  };

  const cost = useMemo(() => costOf(cake), [costOf, cake]);
  const errors = useMemo(() => checkCake(cake, ingredient), [cake, ingredient]);
  const errorOf = (part: 'name' | 'lines') => (shown.has(part) ? errors[part] : undefined);
  const otherErrors = Object.fromEntries(Object.entries(errors.other ?? {}).filter(([part]) => shown.has(part)));
  /** The row she is typing in has no amount for a moment. That doesn't make the price unknown. */
  const suggested = cost.lines.some(({ problem }) => problem === null)
    && cost.lines.every(({ problem }, index) => problem === null || (problem === 'no-amount' && keys[index] === open?.key))
    && Number.isFinite(cost.suggestedPrice) ? cost.suggestedPrice : null;

  // Rows

  const openRow = (key: string, picked = false) => {
    if (open?.key === key) amountField.current?.focus();
    else setOpen({ key, picked });
  };
  const pick = (item: Ingredient) => {
    const line = { ingredientId: item.id, amount: null, unit: startUnit(item, cakes) };
    const row = filling.current;
    filling.current = null;
    adding.current = true;
    if (row !== null && latest.current.keys.includes(row)) {
      const before = latest.current.cake.lines[latest.current.keys.indexOf(row)]!;
      change((now) => setLine(now, row, { ...line, amount: before.amount, unit: before.amount === null ? line.unit : before.unit }));
      setOpen({ key: row, picked: true });
      return;
    }
    change((now) => addLine(now, line));
    setOpen({ key: latest.current.keys.at(-1)!, picked: true });
  };
  const doneWith = (key: string) => {
    const line = latest.current.cake.lines[latest.current.keys.indexOf(key)];
    if (!line?.amount || line.amount < 0) {
      show(key);
      return;
    }
    const picked = open?.picked;
    // The search closes the row when it gets the focus.
    if (picked) searchField.current?.focus({ preventScroll: true });
    else {
      flushSync(() => setOpen(null));
      document.querySelectorAll<HTMLElement>('[data-row]')[latest.current.keys.indexOf(key)]
        ?.querySelector('button')?.focus({ preventScroll: true });
    }
  };
  const remove = (key: string, name: string) => {
    const at = latest.current.keys.indexOf(key);
    const removed = { key, line: latest.current.cake.lines[at]!, after: latest.current.keys[at - 1] ?? null, index: at };
    flushSync(() => {
      change((now) => removeLine(now, key));
      setOpen(null);
    });
    // On to the row that takes its place, for whoever uses a keyboard.
    const rows = document.querySelectorAll<HTMLElement>('[data-row]');
    (rows[at] ?? rows[at - 1])?.querySelector('button')?.focus({ preventScroll: true });
    toast({
      text: `${name} removed`,
      about: id,
      undo: () => {
        if (here.current) change((now) => putBack(now, removed));
        // She has left: her recipe opens again, with the row.
        else reopen(putBack(latest.current, removed).cake);
      },
    });
  };

  // Saving

  const back = useBack(isNew ? '/' : `/cakes/${id}`);
  /** On to the cake's own page, without leaving the form behind in the history. */
  const openCake = (cakeId: string) => {
    const path = `/cakes/${cakeId}`;
    if (!isNew && (cameFrom(path) ?? true)) back();
    else navigate(path, { replace: true });
  };

  const arrived = (sent: Cake, now: ShownCake) => {
    toast({ text: `${sent.name} saved` });
    // Also when she leaves now: Undo in a message may bring her recipe back.
    goOnFrom(now);
    if (!here.current) return;
    setBusy(false);
    setWaiting(null);
    failed.current = undefined;
    setBase(sent);
    // Unless she has typed on: that isn't saved yet.
    if (sameCake(latest.current.cake, sent)) openCake(sent.id);
  };
  const onProblem = (problem: SaveProblem) => {
    setBusy(false);
    setWaiting(null);
    if (problem.mine) {
      failed.current = problem.mine.after;
      goOnFrom(problem.mine);
      // With the mark of what failed, so that a later save clears both, also after a restart.
      draft.keep(latest.current.cake, source);
      draft.flush();
    }
    if (problem.kind === 'refused') setRefused(problem.message);
    else setQuestion(problem);
  };
  const settle = async (sent: Cake, outcome: Promise<SaveOutcome>) => {
    setBusy(true);
    setRefused('');
    const result = await outcome;
    if (result.kind === 'saved') arrived(sent, result.cake!);
    else if (result.kind === 'waiting' && here.current) {
      // It is safe on this phone, and is sent again. The shell says so.
      setBusy(false);
      setBase(sent);
      goOnFrom(result.cake!);
      setWaiting(result.cake!);
    }
  };

  // The change that waited has arrived by itself. (One that failed goes to `onProblem`.)
  const itself = waiting !== null && stored !== undefined && stored.after !== waiting.after && sameCake(stored, waiting);
  useEffect(() => { if (itself) arrived(waiting, stored); }, [itself]);

  const submit = async () => {
    if (busy || !canSave) return;
    const name = cake.name.trim();
    if (!complete(errors)) {
      showErrors();
      return;
    }
    if (waiting && sameCake(cake, waiting)) {
      setBusy(true);
      tryNow();
      // The answer comes through the workspace. Without one she can press again.
      window.setTimeout(() => setBusy(false), 3000);
      return;
    }
    if (!dirty && refused === '') {
      openCake(id);
      return;
    }
    if (name !== cake.name) set({ name });
    const { cake: sent } = latest.current;
    // First of all on this phone. The saver clears it once this very version is stored.
    draft.keep(sent, source);
    draft.flush();
    await settle(sent, save.cake(sent, { onProblem }));
  };

  const showErrors = () => {
    setShown(new Set<Part>(['name', 'lines', ...keys, ...Object.keys(errors.other ?? {})]));
    const [row] = Object.keys(errors.rows);
    const wrongCost = COSTS.find((part) => errors.other?.[part]);
    if (errors.name) nameField.current?.focus();
    else if (errors.other?.tinCm) tinField.current?.focus();
    else if (row !== undefined) {
      const key = keys[Number(row)]!;
      if (ingredient(cake.lines[Number(row)]!.ingredientId ?? '')) openRow(key, open?.key === key && open.picked);
      else document.querySelectorAll<HTMLElement>('[data-row]')[Number(row)]?.querySelector('button')?.focus();
    } else if (errors.lines) searchField.current?.focus({ preventScroll: true });
    else if (wrongCost) {
      flushSync(() => setCostsOpen(true));
      costFields[wrongCost].current?.focus();
    }
  };

  const keepMine = (problem: Question) => {
    setQuestion(null);
    const { theirs, mine } = problem;
    const now = latest.current.cake;
    if (theirs) {
      void settle(now, save.keepMine({ ...now, after: mine.after }, theirs, { onProblem }));
      return;
    }
    // The old one stays deleted, and hers goes on as another cake.
    const { after: _after, ...rest } = now;
    const copy: Cake = { ...rest, id: crypto.randomUUID(), legacyId: null, version: 0 };
    change((all) => ({ ...all, cake: copy }));
    draft.flush();
    void settle(copy, save.cake(copy, { onProblem }));
    giveUp(now, mine);
  };
  /** Nothing of this version is needed any more. */
  const giveUp = (given: ShownCake, problem?: ShownCake) => {
    if (problem) void save.giveUp(problem);
    void draft.drop(given, source);
  };
  const takeTheirs = ({ theirs, mine }: Question) => {
    const given = latest.current.cake;
    setQuestion(null);
    giveUp(given, mine);
    toast({ text: theirs ? 'Kept the other device’s version' : 'Changes discarded', about: id, undo: () => reopen(given) });
    if (theirs) openCake(id);
    else navigate('/', { replace: true });
  };

  // Page calls it Cancel, and goes back by itself. This runs first.
  const onClickCapture = (event: MouseEvent) => {
    if (!(event.target as Element).closest('[data-bar] [aria-label="Cancel"]')) return;
    if (!dirty) return;
    const given = latest.current.cake;
    // A version that failed is also in a message of its own.
    giveUp(given, failed.current !== undefined && failed.current === given.after ? given : undefined);
    toast({ text: 'Changes discarded', about: id, undo: () => reopen(given) });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || form || question) return;
    event.preventDefault();
    event.stopPropagation();
    void submit();
  };

  const again = refused !== '' || waiting !== null;
  return (
    <div onClickCapture={onClickCapture} onKeyDownCapture={onKeyDown}>
      <Page
        title={isNew ? 'New cake' : 'Edit recipe'}
        cancel={isNew ? '/' : `/cakes/${id}`}
        pink
        edge
        actions={(
          <Button busy={busy && 'Saving…'} disabled={!canSave} aria-keyshortcuts="Control+Enter" onClick={() => void submit()}
            // The field she is in keeps the focus, so what it shows on leaving doesn't move the button.
            onMouseDown={(event) => event.preventDefault()}>
            {again ? 'Try again' : 'Save'}
          </Button>
        )}
      >
        <div className={styles.form}>
          <Card large className={styles.about}>
            <span className={styles.picture} data-picture aria-hidden="true"><CakePicture cake={cake} size={104} /></span>
            <Field label="Cake name" error={errorOf('name')}>
              {(fieldId, describedBy) => (
                <input
                  ref={nameField} id={fieldId} type="text" className={styles.name}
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
            <div role="group" aria-label="Type" className={styles.types}>
              {TYPES.map(({ value, text }) => (
                <Chip key={value} selected={cake.type === value} onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { setChosenType(true); set({ type: value }); }}>
                  {text}
                </Chip>
              ))}
            </div>
            <div className={styles.tin}>
              <NumberField
                ref={tinField} label="Tin size" unit="cm" enterKeyHint="next"
                value={orEmpty(cake.tinCm)} error={otherErrors.tinCm}
                onChange={(value, valid) => set({ tinCm: valid ? value : NOT_A_NUMBER })}
                onKeyDown={onlyHere}
                onEnter={() => searchField.current?.focus({ preventScroll: true })}
                onBlur={() => show('tinCm')}
              />
            </div>
          </Card>

          <section aria-labelledby="ingredients" className={styles.ingredients}>
            <h2 id="ingredients">Ingredients</h2>
            {keys.length > 0 && (
              <ul className={styles.rows} aria-label="Recipe">
                {cake.lines.map((line, index) => {
                  const key = keys[index]!;
                  const item = line.ingredientId === null ? undefined : ingredient(line.ingredientId);
                  const isOpen = open?.key === key;
                  return (
                    <RecipeRow
                      key={key} line={line} item={item} cost={cost.lines[index]!}
                      open={isOpen} picked={isOpen && open.picked} amount={amountField}
                      error={shown.has(key) ? errors.rows[index] : undefined}
                      onOpen={() => openRow(key)}
                      onReady={() => { adding.current = false; }}
                      onChange={(fields) => change((now) => setLine(now, key, fields))}
                      onEnter={() => doneWith(key)}
                      onLeave={() => { if (!adding.current) show(key); }}
                      onRemove={() => remove(key, item?.name ?? 'Unknown ingredient')}
                      onPackage={setForm}
                      onChoose={() => {
                        filling.current = key;
                        searchField.current?.focus({ preventScroll: true });
                      }}
                    />
                  );
                })}
              </ul>
            )}
            <IngredientSearch
              ingredients={ingredients} cakes={cakes} lines={cake.lines} field={searchField}
              error={errorOf('lines')}
              hint={keys.length === 0 && (ingredients.some(({ deletedAt }) => deletedAt === null)
                ? 'Pick one, type the amount, then add the next.'
                : 'Type a name, like “flour”. What isn’t in your pantry yet you add right here.')}
              onPick={pick}
              onAdd={(name) => setForm({ name })}
              onFocus={() => { if (!adding.current) setOpen(null); }}
            />
          </section>

          <CakeCosts
            cake={cake} hourlyRate={settings.hourlyRate} open={costsOpen} errors={otherErrors} fields={costFields}
            onToggle={() => setCostsOpen(!costsOpen)} onChange={set} onLeave={show}
          />
          {/* Room to bring the search up to the top while the keyboard takes half of the screen. */}
          {typing && <div className={styles.room} />}
        </div>
      </Page>
      <Totals
        ingredients={cost.ingredients} suggested={suggested}
        message={refused || (draft.kept ? undefined : 'This phone can’t keep your changes. Save before you close Fofa.')}
      />
      {form && (
        <IngredientForm
          start={form}
          recipe={id}
          // `ingredient` still knows only those from before.
          onSaved={(item) => { if (!ingredient(item.id)) pick(item); }}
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
          mine={cake} theirs={question.theirs} onMine={() => keepMine(question)} onTheirs={() => takeTheirs(question)}
          onClose={() => setQuestion(null)}
        />
      )}
    </div>
  );
}
