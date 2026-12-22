// One ingredient of the recipe. Closed it shows the amount; a tap anywhere on it opens the amount
// in place, with its unit and the bin.
import { Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react';
import type { LineCost } from '../../domain/cost';
import { amountText, parseAmount, smallEur, unitText } from '../../domain/format';
import type { CakeLine, Ingredient, Unit } from '../../domain/types';
import { IconButton } from '../../ui/Button';
import { IngredientTile } from '../../ui/IngredientTile';
import { NumberField } from '../../ui/NumberField';
import { convertAmount, nameToShow, unitsLike } from './editing';
import styles from './RecipeRow.module.css';

const keepFocus = (event: SyntheticEvent) => event.preventDefault();

/** For a field whose Enter goes to the search: the same press must not count there too. */
export const onlyHere = (event: KeyboardEvent) => { if (event.key === 'Enter') event.preventDefault(); };

export function RecipeRow({ line, item, missing, cost, open, next, error, amount, onOpen, onReady, onChange, onEnter, onLeave, onRemove, onPantry, onChoose }: {
  line: CakeLine;
  /** Undefined for a row that lost its ingredient in an import. */
  item: Ingredient | undefined;
  /** The database refused `item`, which she had just added. */
  missing: boolean;
  cost: LineCost;
  open: boolean;
  /** Enter goes on to the search. */
  next: boolean;
  error?: string;
  /** The amount field of the open row. */
  amount: RefObject<HTMLInputElement | null>;
  onOpen: () => void;
  /** The amount has the focus. */
  onReady: () => void;
  onChange: (fields: Partial<CakeLine>) => void;
  onEnter: () => void;
  /** The amount loses the focus, to this. */
  onLeave: (next: EventTarget | null) => void;
  onRemove: () => void;
  /** Something about it has to be put right in the pantry. */
  onPantry: (item: Ingredient) => void;
  onChoose: () => void;
}) {
  const place = useRef<HTMLLIElement>(null);
  const name = item?.name ?? 'Unknown ingredient';
  const noPackage = cost.problem === 'no-price';
  const problem = missing ? 'It couldn’t be added to your pantry.' : error ?? (noPackage ? 'Needs a package amount' : undefined);

  // In the same moment as her tap, so that the phone's keyboard stays.
  useLayoutEffect(() => {
    if (!open) return;
    amount.current?.focus({ preventScroll: true });
    place.current!.scrollIntoView({ block: 'nearest' });
  }, [open, amount]);
  // Again after a panel that has closed gave the focus back to the search.
  const ready = useRef(onReady);
  useEffect(() => { ready.current = onReady; });
  useEffect(() => {
    if (!open) return;
    amount.current?.focus({ preventScroll: true });
    ready.current();
  }, [open, amount]);

  const setUnit = (unit: Unit) => {
    onChange({ unit, amount: convertAmount(line.amount, line.unit, unit) });
    // The converted amount is selected, so that she can type another one over it.
    requestAnimationFrame(() => {
      amount.current?.focus({ preventScroll: true });
      amount.current?.select();
    });
  };
  const units = item ? unitsLike(item.unit) : [];

  return (
    <li ref={place} className={[styles.row, open && styles.open, (error || missing) && styles.invalid].filter(Boolean).join(' ')} data-row>
      <div className={styles.what}>
        <IngredientTile ingredient={{ name }} />
        <div className={styles.text}>
          <p className={styles.name}>{nameToShow(name)}</p>
          <p className={styles.cost}>
            <span>{cost.problem ? '–' : smallEur(cost.cost)}</span>
            {item && item.deletedAt !== null && <span className={styles.gone}>Not in your pantry</span>}
          </p>
        </div>
        {!open && item && (
          <button type="button" className={line.amount === null ? `${styles.amount} ${styles.none}` : styles.amount}
            aria-label={`${amountText(line.amount, line.unit)}, change amount of ${name}`} onClick={onOpen}>
            {line.amount === null ? 'Amount' : amountText(line.amount, line.unit)}
          </button>
        )}
        {!item && (
          <>
            <button type="button" className={`${styles.amount} ${styles.alone}`} onClick={onChoose}>Choose</button>
            <IconButton label={`Remove ${name}`} icon={Trash2} onClick={onRemove} />
          </>
        )}
      </div>
      {open && item && (
        <div className={styles.edit}>
          <div className={styles.field}>
            <NumberField
              ref={amount}
              label={`Amount of ${name}`}
              hideLabel
              placeholder="Amount"
              unit={units.length < 2 ? unitText(line.unit) : undefined}
              value={line.amount}
              maxLength={12}
              read={(text) => parseAmount(text, line.unit)}
              enterKeyHint={next ? 'next' : 'done'}
              onChange={(value) => onChange({ amount: value })}
              onKeyDown={onlyHere}
              onEnter={onEnter}
              onBlur={(event) => onLeave(event.relatedTarget)}
            />
          </div>
          {units.length > 1 && (
            <div role="group" aria-label="Unit" className={styles.units}>
              {units.map((unit) => (
                <button key={unit} type="button" aria-pressed={unit === line.unit} onMouseDown={keepFocus} onClick={() => setUnit(unit)}>
                  {unitText(unit)}
                </button>
              ))}
            </div>
          )}
          <IconButton label={`Remove ${name}`} icon={Trash2} className={styles.bin} onMouseDown={keepFocus} onClick={onRemove} />
        </div>
      )}
      {problem && (
        <p className={styles.problem} role={error ? 'alert' : undefined}>
          <span>{problem}</span>
          {(missing || noPackage) && item && item.deletedAt === null && (
            <button type="button" className={styles.fix} onClick={() => onPantry(item)}>{missing ? 'Try again' : 'Enter it now'}</button>
          )}
        </p>
      )}
    </li>
  );
}
