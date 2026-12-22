import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useConnection, useAccount, useSave, useWorkspace, type SaveOutcome } from '../../data/store';
import { cakesUsing, effectsOf, type Effects } from '../../domain/effects';
import { amountText, eur, unitPriceText } from '../../domain/format';
import { together } from '../../domain/package';
import { newCake } from '../../domain/recipe';
import { findIn, inPantry, searchByName } from '../../domain/search';
import type { Ingredient, ShownCake } from '../../domain/types';
import { ingredientTint } from '../../drawings/choose';
import { Button } from '../../ui/Button';
import { Card, CardButton } from '../../ui/Card';
import { Page } from '../../ui/Page';
import { SearchField } from '../../ui/SearchField';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { startUnit } from '../EditCake/editing';
import { reopen } from '../EditCake/opening';
import { IngredientForm } from './IngredientForm';
import { IngredientPicture } from './IngredientPicture';
import styles from './Pantry.module.css';
import { PriceChanges } from './PriceChanges';
import { useReopened } from './unfinished';

/** With more ingredients than this the list can be searched. */
const FEW = 8;

interface OpenForm {
  start: Partial<Ingredient>;
  another?: boolean;
  /** It was opened from this cake's recipe. */
  recipe?: string;
  /** Opened without a connection: only for looking, until it is back. */
  looking: boolean;
}

/** What she has just changed, and what it was before. */
interface Changed {
  item: Ingredient;
  before: Ingredient;
  effects: Effects<ShownCake>;
}

export function Pantry() {
  const workspace = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const [query, setQuery] = useKeptText('find');
  const [form, setForm] = useState<OpenForm | null>(null);
  const [removing, setRemoving] = useState<Ingredient | null>(null);
  const [changed, setChanged] = useState<Changed | null>(null);

  useReopened(undefined, (start, { another, recipe }) => {
    if (form || changed || removing) return false;
    setForm({ start, another, recipe, looking: false });
  });

  /** While the app is starting there is no notice yet, and what she does is taken. */
  const offline = !canSave && notice !== null;
  const items = inPantry(workspace.ingredients);
  const searching = items.length > FEW;
  const text = searching ? query.trim() : '';
  const found = text === '' ? inOrder(items) : searchByName(items, text);
  const empty = items.length === 0;

  const add = (name?: string) => setForm({ start: name ? { name } : {}, another: true, looking: false });

  // From what she saved: what another device changed since is asked about, not overwritten.
  const undo = (item: Ingredient, before: Ingredient) => void save.ingredient(before, item);
  /** Back to the recipe she was in, with the ingredient. */
  const goOnWith = (recipe: string, item: Ingredient) => {
    const cake = workspace.cakes.find(({ id }) => id === recipe) ?? newCake(crypto.randomUUID(), workspace.settings);
    reopen({ ...cake, lines: [...cake.lines, { ingredientId: item.id, amount: null, unit: startUnit(item, workspace.cakes) }] });
  };
  // `workspace` is still the one from before the change.
  const saved = async (item: Ingredient, outcome: Promise<SaveOutcome>) => {
    const before = workspace.ingredient(item.id);
    if (!before) {
      toast({ text: `${item.name} saved` });
      // Once the form is closed.
      if (form?.recipe !== undefined) setTimeout(goOnWith, 0, form.recipe, item);
      return;
    }
    const effects = effectsOf(workspace.cakes, workspace.ingredients, item, workspace.settings);
    const some = effects.prices.length + effects.keeps.length + effects.incomplete.length > 0;
    if (some) setChanged({ item, before, effects });
    // Refused, or changed on another device too: the app says so, or asks.
    if ((await outcome).kind === 'refused') setChanged((now) => (now?.item === item ? null : now));
    else if (!some) toast({ text: `${item.name} saved`, about: item.id, undo: () => undo(item, before) });
  };
  const close = (unsaved?: Partial<Ingredient>) => {
    const { another, recipe } = form!;
    setForm(null);
    if (!unsaved) return;
    const name = (unsaved.id && workspace.ingredient(unsaved.id)?.name) || unsaved.name?.trim();
    toast({
      text: unsaved.id ? `Your change to ${name} wasn’t saved` : `${name || 'The ingredient'} wasn’t saved`,
      undo: () => setForm({ start: unsaved, another, recipe, looking: false }),
    });
  };
  const remove = (item: Ingredient) => {
    setRemoving(null);
    setForm(null);
    void save.remove('ingredients', item.id);
    toast({ text: `${item.name} deleted`, about: item.id, undo: () => void save.restore('ingredients', item.id) });
  };
  const askToRemove = (item: Ingredient) => {
    if (cakesUsing(workspace.cakes, item.id).length > 0) setRemoving(item);
    else remove(item);
  };

  const opened = form?.start.id === undefined ? undefined : workspace.ingredient(form.start.id);
  const search = searching && <SearchField label="Find an ingredient" value={query} onChange={setQuery} />;

  return (
    <Page
      title="Pantry" pink main wide
      actions={!empty && <Button icon={Plus} className={styles.add} disabled={offline} onClick={() => add()}><span>Add ingredient</span></Button>}
      edge={search ? <div className={styles.search}>{search}</div> : true}
    >
      {empty ? <Empty disabled={offline} onAdd={() => add()} /> : (
        <ul className={styles.list}>
          {found.map((item) => (
            <Row key={item.id} item={item} query={text} onOpen={() => setForm({ start: { id: item.id }, looking: offline })} />
          ))}
        </ul>
      )}
      <div role="status">
        {!empty && found.length === 0 && (
          <div className={styles.none}>
            <span className={styles.drawing}><IngredientPicture name={text} /></span>
            <p>No ingredient matches “{text}”.</p>
            <Button icon={Plus} kind="outline" disabled={offline} onClick={() => add(text)}>{`Add “${text}”`}</Button>
            <Button kind="quiet" onClick={() => setQuery('')}>Show all</Button>
          </div>
        )}
      </div>

      {form && (
        <IngredientForm
          start={form.start}
          another={form.another}
          recipe={form.recipe}
          onSaved={saved}
          onClose={close}
          onDelete={opened && (() => askToRemove(opened))}
          locked={form.looking && offline && 'You’re offline. You can look, and change it later.'}
        />
      )}
      <Sheet title={`Delete ${removing && together(removing.name)}?`} open={removing !== null} onClose={() => setRemoving(null)}
        footer={(
          <>
            <Button kind="quiet" onClick={() => setRemoving(null)}>Keep</Button>
            <Button kind="danger" onClick={() => remove(removing!)}>Delete</Button>
          </>
        )}
      >
        <p className={styles.question}>{removing && usedIn(cakesUsing(workspace.cakes, removing.id).map(({ name }) => name))}</p>
      </Sheet>
      {changed && (
        <PriceChanges
          name={changed.item.name}
          effects={changed.effects}
          onClose={() => setChanged(null)}
          onUndo={() => { setChanged(null); undo(changed.item, changed.before); }}
        />
      )}
    </Page>
  );
}

function Empty({ disabled, onAdd }: { disabled: boolean; onAdd: () => void }) {
  return (
    <Card large className={styles.empty}>
      <div className={styles.stage} aria-hidden="true">
        <IngredientPicture name="Eggs" />
        <IngredientPicture name="Flour" />
        <IngredientPicture name="Butter" />
      </div>
      <h2>Nothing in your pantry yet</h2>
      <p>Add what you bake with and what you paid, and Fofa works out what each cake costs.</p>
      <Button icon={Plus} full disabled={disabled} onClick={onAdd}>Add ingredient</Button>
    </Card>
  );
}

function Row({ item, query, onOpen }: { item: Ingredient; query: string; onOpen: () => void }) {
  const [price, per] = unitPriceText(item)?.split('/') ?? [];
  const paid = item.amount === null ? eur(item.price) : `${eur(item.price)} for ${amountText(item.amount, item.unit)}`;
  return (
    <li className={styles.item}>
      <CardButton className={styles.row} onClick={onOpen}>
        <span className={styles.tile} style={{ background: ingredientTint(item) }}><IngredientPicture name={item.name} /></span>
        <span className={styles.text}>
          <span className={styles.name} data-name><Name name={together(item.name)} query={query} /></span>{' '}
          <span className={styles.facts}>
            <span className={styles.paid}>
              <span>{paid}</span>
              {price === undefined && <strong>Needs a package amount</strong>}
            </span>{' '}
            {price !== undefined && <span className={styles.price} data-unit-price>{price}<small>/{per}</small></span>}
          </span>{' '}
          {item.note && <span className={styles.shop}>{item.note}</span>}
        </span>
      </CardButton>
    </li>
  );
}

/** While she searches, the parts that match stand out. */
function Name({ name, query }: { name: string; query: string }) {
  const parts = findIn(name, query);
  if (parts.length === 0) return name;
  return (
    <span className={styles.matched}>
      {parts.map(([start, end], index) => (
        <span key={start}>{name.slice(parts[index - 1]?.[1] ?? 0, start)}<mark>{name.slice(start, end)}</mark></span>
      ))}
      {name.slice(parts.at(-1)![1])}
    </span>
  );
}

/** By name. Those that hold up a cake's price come first. */
function inOrder(items: readonly Ingredient[]): Ingredient[] {
  const missing = (item: Ingredient) => Number(unitPriceText(item) === null);
  return [...items].sort((a, b) => missing(b) - missing(a) || a.name.localeCompare(b.name, 'pt') || a.note.localeCompare(b.note, 'pt'));
}

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** "Used in Lemon cake and Tiramisu." At most three by name. */
function usedIn(names: string[]): string {
  const rest = names.length - 3;
  const some = rest > 0 ? [...names.slice(0, 3), `${rest} more`] : names;
  // "It" is the ingredient.
  return `Used in ${listed.format(some)}. It keeps its last price there.`;
}

/** Text that is still there when she comes back to this screen, and gone when she opens it anew. */
function useKeptText(name: string): [string, (text: string) => void] {
  const [text, setText] = useState(() => String((history.state as Record<string, unknown> | null)?.[name] ?? ''));
  return [text, (next) => {
    setText(next);
    history.replaceState({ ...(history.state as object | null), [name]: next }, '');
  }];
}
