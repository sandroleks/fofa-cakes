// The search under the recipe. Picking something adds it. It is a combobox: the focus stays in
// the field, so the keyboard stays open from one ingredient to the next.
import { Plus, Search, X } from 'lucide-react';
import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject, type SyntheticEvent,
} from 'react';
import { amountText, unitPriceText } from '../../domain/format';
import { canAddToPantry, findIn, inPantry, searchByName } from '../../domain/search';
import type { Cake, CakeLine, Ingredient } from '../../domain/types';
import { IconButton } from '../../ui/Button';
import { IngredientTile } from '../../ui/IngredientTile';
import { useTyping } from '../../ui/typing';
import { mostUsed, nameToShow } from './editing';
import styles from './IngredientSearch.module.css';

const MOST = 6;
/** With the keyboard open there is room for at least so many. */
const IN_SIGHT = 4;

/** A tap here keeps the focus, and so the keyboard, where it is. */
const keepFocus = (event: SyntheticEvent) => event.preventDefault();

export function IngredientSearch({ ingredients, cakes, lines, field, error, hint, onPick, onAdd, onFocus }: {
  /** The deleted ones too: they are left out here. */
  ingredients: readonly Ingredient[];
  cakes: readonly Cake[];
  /** What this cake has already. */
  lines: readonly CakeLine[];
  field: RefObject<HTMLInputElement | null>;
  error?: string;
  hint?: ReactNode;
  onPick: (item: Ingredient) => void;
  onAdd: (name: string) => void;
  onFocus: () => void;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [closed, setClosed] = useState(false);
  /** The option that Enter picks. -1 for none. */
  const [active, setActive] = useState(-1);

  const text = query.trim();
  const { found, isNew } = useMemo(() => ({
    found: (text === '' ? mostUsed(ingredients, cakes, lines) : searchByName(inPantry(ingredients), text)).slice(0, MOST),
    isNew: canAddToPantry(ingredients, text),
  }), [ingredients, cakes, lines, text]);
  const count = found.length + (isNew ? 1 : 0);
  const open = focused && !closed && count > 0;
  const current = open ? Math.min(active, count - 1) : -1;

  const type = (next: string) => {
    setQuery(next);
    setClosed(false);
    // Enter picks the best match, but nothing before she has typed.
    setActive(next.trim() === '' ? -1 : 0);
  };
  const choose = (index: number) => {
    const item = found[index];
    type('');
    if (item) onPick(item);
    else onAdd(text);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (count === 0) return;
      event.preventDefault();
      setClosed(false);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(current < 0 && step < 0 ? count - 1 : (current + step + count) % count);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setClosed(true);
    }
  };

  useStayInSight({ box, panel, active: focused, open, count });

  const option = (index: number) => ({
    id: `${id}-${index}`,
    role: 'option',
    'aria-selected': index === current,
    onClick: () => choose(index),
    onPointerMove: () => { if (index !== current) setActive(index); },
  });

  return (
    <div>
      <div ref={box} className={[styles.box, open && styles.open, error && styles.invalid].filter(Boolean).join(' ')}>
        {/* A form, so that the key of any phone's keyboard works like Enter. */}
        <form
          className={styles.field}
          onSubmit={(event) => {
            event.preventDefault();
            if (current >= 0) choose(current);
            // Nothing typed: she is done, and the keyboard goes.
            else if (text === '') field.current?.blur();
          }}
        >
          <Search aria-hidden size={22} strokeWidth={2} />
          <input
            ref={field}
            type="text"
            role="combobox"
            aria-label="Add an ingredient"
            placeholder="Add an ingredient"
            aria-expanded={open}
            aria-controls={open ? `${id}-list` : undefined}
            aria-activedescendant={current >= 0 ? `${id}-${current}` : undefined}
            aria-autocomplete="list"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            enterKeyHint={text === '' ? 'done' : 'next'}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(event) => type(event.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => { setFocused(true); setClosed(false); onFocus(); }}
            onBlur={() => setFocused(false)}
            onClick={() => setClosed(false)}
          />
          {query !== '' && (
            <IconButton label="Clear search" icon={X} onMouseDown={keepFocus}
              onClick={() => { type(''); field.current?.focus({ preventScroll: true }); }} />
          )}
        </form>
        {open && (
          <div ref={panel} className={styles.drop}>
            <ul id={`${id}-list`} role="listbox" aria-label="Ingredients" className={styles.panel} onMouseDown={keepFocus}>
              {found.map((item, index) => {
                const used = lines.find(({ ingredientId }) => ingredientId === item.id);
                const twin = found.some((other) => other !== item && other.name === item.name);
                return (
                  <li key={item.id} {...option(index)} className={styles.option}>
                    <IngredientTile ingredient={item} size={36} />
                    <span className={styles.name}>
                      <Name name={nameToShow(item.name)} query={text} />
                      {twin && item.note && <span className={styles.shop}>{item.note}</span>}
                    </span>
                    <span className={styles.price}>
                      {used ? `Added${used.amount === null ? '' : `, ${amountText(used.amount, used.unit)}`}` : unitPriceText(item)}
                    </span>
                  </li>
                );
              })}
              {isNew && (
                <li {...option(found.length)} className={`${styles.option} ${styles.add}`}>
                  <span className={styles.plus} aria-hidden="true"><Plus size={22} strokeWidth={2.2} /></span>
                  <span className={styles.name}>Add “{text}” to the pantry</span>
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
      {error && <p id={`${id}-error`} className={styles.error}>{error}</p>}
      {hint && !error && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}

/** The parts that match stand out. */
function Name({ name, query }: { name: string; query: string }) {
  const parts = findIn(name, query);
  if (query === '' || parts.length === 0) return name;
  return (
    <span className={styles.matched}>
      {parts.map(([start, end], index) => (
        <span key={start}>{name.slice(parts[index - 1]?.[1] ?? 0, start)}<mark>{name.slice(start, end)}</mark></span>
      ))}
      {name.slice(parts.at(-1)![1])}
    </span>
  );
}

/**
 * With the keyboard open the field always goes to the same place, high enough for its best matches,
 * and with the row she has just added above it when there is room. Without a keyboard only as far
 * as needed to show the whole list.
 */
function useStayInSight({ box, panel, active, open, count }: {
  box: RefObject<HTMLElement | null>;
  panel: RefObject<HTMLElement | null>;
  active: boolean;
  open: boolean;
  count: number;
}) {
  const typing = useTyping();
  useLayoutEffect(() => {
    if (!active || !typing) return;
    const field = box.current!.getBoundingClientRect();
    const top = (document.querySelector('[data-bar]')?.getBoundingClientRect().bottom ?? 0) + 8;
    const bottom = document.querySelector('[data-totals]')?.getBoundingClientRect().top ?? window.innerHeight;
    const last = document.querySelector('[data-row]:last-child')?.getBoundingClientRect();
    const row = last ? field.top - last.top : 0;
    const needed = 58 + IN_SIGHT * 52;
    const above = bottom - top - needed >= row ? row : 0;
    // At once: she types on without waiting, and a gentle scroll would still be running when the keyboard moves.
    window.scrollBy(0, field.top - top - above);
  }, [active, typing, box]);

  useEffect(() => {
    if (!open || typing) return;
    const place = panel.current!.getBoundingClientRect();
    const top = (document.querySelector('[data-bar]')?.getBoundingClientRect().bottom ?? 0) + 8;
    const field = box.current!.getBoundingClientRect().top;
    // Down until the list fits, but never so far that the field itself goes; or up to the field.
    const below = place.bottom - window.innerHeight;
    if (field < top || below > 0) window.scrollBy(0, Math.min(Math.max(below, 0), field - top));
  }, [open, typing, count, box, panel]);
}
