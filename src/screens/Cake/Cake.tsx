import { Clock, Egg, Package, Pencil, Truck, type LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'wouter';
import { useAccount, useConnection, useWorkspace } from '../../data/store';
import type { CakeCost } from '../../domain/cost';
import { eur, numberText } from '../../domain/format';
import { canBePrice, roundPrice, samePrice } from '../../domain/price';
import type { Cake as CakeData, CakeType, ShownCake } from '../../domain/types';
import { cakeTint } from '../../drawings/choose';
import type { Tint } from '../../drawings/tints';
import { ButtonLink } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Chip } from '../../ui/Chip';
import { CoverPage } from '../../ui/CoverPage';
import { IconTile } from '../../ui/IconTile';
import { IngredientTile } from '../../ui/IngredientTile';
import { NumberField } from '../../ui/NumberField';
import { Page } from '../../ui/Page';
import { MISSING } from '../missing';
import styles from './Cake.module.css';
import { KeepPanel } from './KeepPanel';
import { usePrices } from './prices';

const TYPES: Record<CakeType, string> = { cheesecake: 'Cheesecake', cake: 'Cake', dessert: 'Dessert' };

export function Cake({ id }: { id: string }) {
  const { cakes, costOf } = useWorkspace();
  const cake = cakes.find((item) => item.id === id);
  if (!cake) return <Gone />;
  return costOf(cake).problems.length > 0
    ? <Incomplete cake={cake} cost={costOf(cake)} />
    : <Priced key={cake.id} cake={cake} />;
}

function Gone() {
  return (
    <Page title="This cake isn’t here any more." back="/" pink>
      <p><Link href="/" className={styles.link}>Cakes</Link></p>
    </Page>
  );
}

/** What the page of every cake has: the drawing, the name and the button. */
const cover = (cake: CakeData) => ({
  list: 'cakes',
  id: cake.id,
  title: cake.name,
  subtitle: TYPES[cake.type] + (cake.tinCm === null ? '' : `, ${numberText(cake.tinCm)} cm tin`),
  tint: cakeTint(cake),
  picture: <CakePicture cake={cake} size={262} />,
  back: '/',
  buttons: <ButtonLink href={`/cakes/${cake.id}/edit`} icon={Pencil} full>Edit recipe</ButtonLink>,
});

interface Typed {
  /** Null when the field is empty, which means the suggested price, or when it holds no number. */
  number: number | null;
  /** The field holds a number, or nothing. */
  valid: boolean;
  /** The cake as it was when she began. */
  from: ShownCake;
  /** She has left the field with something that can't be a price. */
  wrong: boolean;
  /** Text from an earlier turn no longer counts. */
  turn: number;
}

const isPrice = ({ number, valid }: Typed) => valid && (number === null || canBePrice(number));

function Priced({ cake: stored }: { cake: ShownCake }) {
  const { costOf } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const { withPrice, isKept, turn: turnOf, change } = usePrices();
  const panel = useRef<HTMLElement>(null);

  const cake = withPrice(stored);
  const turn = turnOf(cake);
  /** What she types, until she is done. */
  const [state, setState] = useState<Typed | null>(null);
  const typed = state?.turn === turn ? state : null;
  /** Counts how often her text was replaced by a price. */
  const [resets, setResets] = useState(0);

  // While her session is checked, just after a start, she can type already: it is saved a moment later.
  const readOnly = !canSave && notice !== null;
  const price = typed ? typed.number : cake.myPrice;
  const cost = useMemo(() => costOf({ ...cake, myPrice: price }), [costOf, cake, price]);
  /** No result for something that isn't a number, or that she left as a price that can't be. */
  const known = typed === null || (typed.valid && (typed.number ?? 0) >= 0 && !typed.wrong);
  const suggested = costOf(cake).suggestedPrice;
  const round = roundPrice(suggested);

  /** Saves what she typed, if it is a price and another one than before. */
  const finish = (leaving = false) => {
    if (!typed) return;
    if (!isPrice(typed)) {
      if (!leaving) setState({ ...typed, wrong: true });
      return;
    }
    setState(null);
    // A price that waits for the connection is newer than the one she started from.
    const before = isKept(cake) ? cake.myPrice : typed.from.myPrice;
    const same = typed.number === null ? before === null : samePrice(typed.number, before ?? suggested);
    if (!same) change(typed.from, typed.number);
  };

  const choose = (chosen: number | null) => {
    setState(null);
    setResets(resets + 1);
    if (chosen !== cake.myPrice) change(typed?.from ?? stored, chosen);
  };

  // Leaving the screen, or the app, is leaving the field, even if the browser doesn't say so.
  const leave = useRef(() => {});
  useLayoutEffect(() => { leave.current = () => finish(true); });
  useLayoutEffect(() => () => leave.current(), []);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') leave.current(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', hidden);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape' || !typed) return;
    setState(null);
    setResets(resets + 1);
  };

  const inUse = (value: number) => known && samePrice(cost.price, value);
  const chip = (value: number, text: string, chosen: number | null) => (
    <Chip
      selected={inUse(value)}
      disabled={readOnly}
      // Pressing it must not make the field save what is half typed.
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        choose(chosen);
        // Once the text is gone, so that leaving the field saves nothing more. The keyboard goes with it.
        const button = event.currentTarget;
        queueMicrotask(() => button.focus({ preventScroll: true }));
      }}
    >
      {text}
    </Chip>
  );

  return (
    <CoverPage
      {...cover(cake)}
      lead={(
        <>
          <NumberField
            label="What will you charge?"
            format="price"
            big
            unit="€"
            enterKeyHint="done"
            maxLength={14}
            value={typed ? typed.number : cost.price}
            resetKey={`${turn} ${resets}`}
            readOnly={readOnly}
            error={typed?.wrong && (typed.valid ? 'Enter a price above 0 €.' : 'Enter a price like 65,00.')}
            hint={isKept(cake) && notice !== null && 'Not saved yet. Fofa keeps trying.'}
            together={panel}
            onChange={(number, valid) => setState({ number, valid, from: typed?.from ?? stored, wrong: false, turn })}
            // Leaving also puts the keyboard away.
            onKeyDown={onKeyDown}
            onEnter={() => (document.activeElement as HTMLElement).blur()}
            onBlur={(event) => {
              // Undo for this cake drops what is half typed, so there is nothing to save first.
              const undo = (event.relatedTarget as HTMLElement | null)?.closest<HTMLElement>('[data-undo]');
              if (undo?.dataset.undo !== cake.id) finish();
            }}
          />
          <div role="group" aria-labelledby="suggested" className={styles.suggested}>
            <span id="suggested">Suggested</span>
            <div className={styles.chips}>
              {chip(suggested, eur(suggested), null)}
              {round !== null && chip(round, `${numberText(round)} €`, round)}
            </div>
          </div>
        </>
      )}
    >
      <KeepPanel ref={panel} price={cost.price} cost={cost.total} known={known} />
      <Costs cake={cake} cost={cost} />
    </CoverPage>
  );
}

function Costs({ cake, cost }: { cake: CakeData; cost: CakeCost }) {
  const rows: { name: string; amount: number; icon: LucideIcon; tint: Tint }[] = [
    { name: `Your time, ${numberText(cake.labourHours)} h`, amount: cost.labour, icon: Clock, tint: 'raspberry' },
    { name: 'Ingredients', amount: cost.ingredients, icon: Egg, tint: 'butter' },
    { name: 'Box and energy', amount: cake.box + cake.energy, icon: Package, tint: 'pistachio' },
    ...(cake.delivery > 0 ? [{ name: 'Delivery', amount: cake.delivery, icon: Truck, tint: 'lilac' as const }] : []),
  ];
  return (
    <section className={styles.costs} aria-label="What it costs you">
      <dl>
        {rows.sort((a, b) => b.amount - a.amount).map(({ name, amount, icon, tint }) => (
          <div key={icon.displayName}>
            <dt><IconTile icon={icon} tint={tint} />{name}</dt>
            <dd>{eur(amount)}</dd>
          </div>
        ))}
        <div className={styles.total}><dt>Total cost</dt><dd>{eur(cost.total)}</dd></div>
      </dl>
      <p>Your time is already counted in the costs.</p>
    </section>
  );
}

/** Instead of a price: what to complete, ingredient by ingredient. */
function Incomplete({ cake, cost }: { cake: CakeData; cost: CakeCost }) {
  const { ingredient } = useWorkspace();
  return (
    <CoverPage
      {...cover(cake)}
      lead={(
        <div className={styles.incomplete}>
          <h2>No price yet</h2>
          <p>Complete the recipe to see what this cake costs and what to charge.</p>
          <ul>
            {cost.lines.map(({ line, problem }, index) => {
              if (!problem) return null;
              const name = (line.ingredientId !== null && ingredient(line.ingredientId)?.name) || `Ingredient ${index + 1}`;
              return (
                <li key={index}>
                  <IngredientTile ingredient={{ name }} />
                  <span><b>{name}</b><span>{MISSING[problem]}</span></span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    />
  );
}
