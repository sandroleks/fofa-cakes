// One ingredient of the recipe. Closed it shows the amount; a tap anywhere on it opens the amount
// in place, with its unit and the bin.
import { Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react';
import type { LineCost } from '../../domain/cost';
import { amountText, eur, unitText } from '../../domain/format';
import type { CakeLine, Ingredient, Unit } from '../../domain/types';
import { IconButton } from '../../ui/Button';
import { IngredientTile } from '../../ui/IngredientTile';
import { NumberField } from '../../ui/NumberField';
import { convertAmount, nameToShow, unitsLike } from './editing';
import styles from './RecipeRow.module.css';

const keepFocus = (event: SyntheticEvent) => event.preventDefault();

/** For a field whose Enter goes to the search: the same press must not count there too. */
export const onlyHere = (event: KeyboardEvent) => { if (event.key === 'Enter') event.preventDefault(); };

export function RecipeRow({ line, item, cost, open, picked, error, amount, onOpen, onReady, onChange, onEnter, onLeave, onRemove, onPackage, onChoose }: {
  line: CakeLine;
  /** Undefined for a row that lost its ingredient in an import. */
  item: Ingredient | undefined;
  cost: LineCost;
  open: boolean;
  /** Just added from the search: Enter goes back there. */
  picked: boolean;
  error?: string;
  /** The amount field of the open row. */
  amount: RefObject<HTMLInputElement | null>;
  onOpen: () => void;
  /** The amount has the focus. */
  onReady: () => void;
  onChange: (fields: Partial<CakeLine>) => void;
  onEnter: () => void;
  onLeave: () => void;
  onRemove: () => void;
  /** The pantry doesn't know how much is in a package. */
  onPackage: (item: Ingredient) => void;
  onChoose: () => void;
}) {
  const place = useRef<HTMLLIElement>(null);
  const name = item?.name ?? 'Unknown ingredient';
  const problem = error ?? (cost.problem === 'no-price' ? 'Needs a package amount' : undefined);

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
    <li ref={place} className={[styles.row, open && styles.open, error && styles.invalid].filter(Boolean).join(' ')} data-row>
      <div className={styles.what}>
        <IngredientTile ingredient={{ name }} />
        <div className={styles.text}>
          <p className={styles.name}>{nameToShow(name)}</p>
          <p className={styles.cost}>
            <span>{cost.problem ? '–' : eur(cost.cost)}</span>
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
              enterKeyHint={picked ? 'next' : 'done'}
              onChange={(value) => onChange({ amount: value })}
              onKeyDown={onlyHere}
              onEnter={onEnter}
              // Going to another app blurs too, but then the field is still the active one: not left.
              onBlur={(event) => { if (document.activeElement !== event.target) onLeave(); }}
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
          {cost.problem === 'no-price' && item && item.deletedAt === null && (
            <button type="button" className={styles.fix} onClick={() => onPackage(item)}>Enter it now</button>
          )}
        </p>
      )}
    </li>
  );
}
