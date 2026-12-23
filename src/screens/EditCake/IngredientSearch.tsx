// The search under the recipe. Picking something adds it. It is a combobox: the focus stays in
// the field, so the keyboard stays open from one ingredient to the next.
import { Plus, Search, X } from 'lucide-react';
import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent,
  type ReactNode, type RefObject, type SyntheticEvent,
} from 'react';
import { amountText, unitPriceText } from '../../domain/format';
import { canAddToPantry, inPantry, searchByName } from '../../domain/search';
import type { Cake, CakeLine, Ingredient } from '../../domain/types';
import { IconButton } from '../../ui/Button';
import { IngredientTile } from '../../ui/IngredientTile';
import { Name } from '../../ui/Name';
import { isOver, useTyping, whenKeyboardGoes } from '../../ui/typing';
import { mostUsed, nameToShow } from './editing';
import styles from './IngredientSearch.module.css';

const MOST = 6;
/** With the keyboard open there is room for at least so many. */
const IN_SIGHT = 4;
/** What a keyboard over the page leaves of it, more or less. */
const HALF = 0.5;

/** A tap here keeps the focus, and so the keyboard, where it is. */
const keepFocus = (event: SyntheticEvent) => event.preventDefault();

export function IngredientSearch({
  ingredients, cakes, lines, field, query, asked, error, hint, onQuery, onPick, onAdd, onFocus, onLeave,
}: {
  /** The deleted ones too: they are left out here. */
  ingredients: readonly Ingredient[];
  cakes: readonly Cake[];
  /** What this cake has already. */
  lines: readonly CakeLine[];
  field: RefObject<HTMLInputElement | null>;
  query: string;
  /** She wanted to save with `query` still here. */
  asked: boolean;
  error?: string;
  hint?: ReactNode;
  onQuery: (text: string) => void;
  onPick: (item: Ingredient) => void;
  onAdd: (name: string) => void;
  onFocus: () => void;
  /** It loses the focus, to this. */
  onLeave: (next: EventTarget | null) => void;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [closed, setClosed] = useState(false);
  /** The option that Enter picks. -1 for none. */
  const [active, setActive] = useState(query.trim() === '' ? -1 : 0);

  /** Where the mouse was last seen over the list, since it opened or changed. */
  const pointer = useRef<{ x: number; y: number } | null>(null);

  const text = query.trim();
  const { found, isNew } = useMemo(() => ({
    found: (text === '' ? mostUsed(ingredients, cakes, lines) : searchByName(inPantry(ingredients), text)).slice(0, MOST),
    isNew: canAddToPantry(ingredients, text),
  }), [ingredients, cakes, lines, text]);
  const count = found.length + (isNew ? 1 : 0);
  const open = focused && !closed && count > 0;
  /** Its room stays until her tap has arrived, so that nothing moves away from under the finger. */
  const room = useUntilLifted(open);
  const current = open ? Math.min(active, count - 1) : -1;

  const type = (next: string) => {
    onQuery(next);
    setClosed(false);
    pointer.current = null;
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

  useCloseOnScroll(open, box, () => setClosed(true));
  const stopWatching = useRef(() => {});
  useEffect(() => () => stopWatching.current(), []);

  useStayInSight({ box, panel, active: focused, open, count });

  const option = (index: number) => ({
    id: `${id}-${index}`,
    role: 'option',
    'aria-selected': index === current,
    onClick: () => choose(index),
    onPointerMove: ({ clientX, clientY }: PointerEvent) => {
      const before = pointer.current;
      pointer.current = { x: clientX, y: clientY };
      // A list that opens under a mouse at rest, or where her finger was last, isn't a choice.
      if (!before || (before.x === clientX && before.y === clientY)) return;
      if (index !== current) setActive(index);
    },
  });

  return (
    <div>
      <div ref={box} className={[styles.box, open && styles.open, error && styles.invalid].filter(Boolean).join(' ')}>
        {/* A form, so that the key of any phone's keyboard works like Enter. */}
        <form
          data-field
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
            onFocus={(event) => {
              setFocused(true);
              pointer.current = null;
              setClosed(false);
              onFocus();
              const input = event.target;
              stopWatching.current();
              // With the keyboard put away she is done here, and sees what lies under the list.
              stopWatching.current = whenKeyboardGoes(input, () => input.blur());
            }}
            onBlur={(event) => {
              setFocused(false);
              // Going to another app: it stays the active element.
              if (document.activeElement === event.target) return;
              stopWatching.current();
              onLeave(event.relatedTarget);
            }}
            onClick={() => setClosed(false)}
          />
          {query !== '' && (
            <IconButton label="Clear search" icon={X} onMouseDown={keepFocus}
              onClick={() => { type(''); field.current?.focus({ preventScroll: true }); }} />
          )}
        </form>
        {room && (
          <div ref={panel} className={open ? styles.drop : `${styles.drop} ${styles.closed}`}>
            <div className={styles.panel} onMouseDown={keepFocus}>
              {asked && text !== '' && (
                <p role="alert" className={styles.asked}>“{text}” isn’t in the recipe yet. Pick it, or clear it.</p>
              )}
              <ul id={`${id}-list`} role="listbox" aria-label="Ingredients">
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
          </div>
        )}
      </div>
      {error && <p id={`${id}-error`} className={styles.error}>{error}</p>}
      {hint && !error && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}

/** After a finger lifts, the browser still has its click to deliver, in ms. */
const TAP = 300;

/** True while `on`, and when that ends under a finger, until it has lifted. */
function useUntilLifted(on: boolean): boolean {
  const [held, setHeld] = useState(false);
  const isOn = useRef(on);
  useEffect(() => { isOn.current = on; });
  useEffect(() => {
    let timer: number | undefined;
    const down = () => {
      window.clearTimeout(timer);
      if (isOn.current) setHeld(true);
    };
    const up = () => { timer = window.setTimeout(() => setHeld(false), TAP); };
    // Captured, before anything can close.
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  return on || held;
}

/** She scrolls to see something else. Not by the list itself, which may be longer than the screen. */
function useCloseOnScroll(on: boolean, box: RefObject<HTMLElement | null>, close: () => void) {
  const now = useRef(close);
  useEffect(() => { now.current = close; });
  useEffect(() => {
    if (!on) return;
    const look = (event: Event) => { if (!box.current?.contains(event.target as Node)) now.current(); };
    window.addEventListener('touchmove', look, { passive: true });
    window.addEventListener('wheel', look, { passive: true });
    return () => {
      window.removeEventListener('touchmove', look);
      window.removeEventListener('wheel', look);
    };
  }, [on, box]);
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
    const form = box.current!.querySelector('form')!;
    const field = form.getBoundingClientRect();
    const option = parseFloat(getComputedStyle(box.current!).getPropertyValue('--option'));
    if (isOver()) {
      // The bar and the totals are out of the way. Where the top is, the browser knows best.
      const last = document.querySelector('[data-row]:last-child');
      const row = last ? field.top - last.getBoundingClientRect().top : 0;
      const fits = window.innerHeight * HALF >= row + field.height + IN_SIGHT * option;
      (last && fits ? last : form).scrollIntoView({ block: 'start' });
      return;
    }
    const top = (document.querySelector('[data-bar]')?.getBoundingClientRect().bottom ?? 0) + parseFloat(getComputedStyle(box.current!).getPropertyValue('--air'));
    const bottom = document.querySelector('[data-totals]')?.getBoundingClientRect().top ?? window.innerHeight;
    const last = document.querySelector('[data-row]:last-child')?.getBoundingClientRect();
    const row = last ? field.top - last.top : 0;
    const above = bottom - top - field.height - IN_SIGHT * option >= row ? row : 0;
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
