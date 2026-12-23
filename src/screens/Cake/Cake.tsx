import { Clock, Egg, Package, Pencil, Truck, type LucideIcon } from 'lucide-react';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'wouter';
import { useAccount, useConnection, useTyping, useWorkspace } from '../../data/store';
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
import { NothingOpen } from '../../ui/Sides';
import { BesideList } from '../../ui/wide';
import { MISSING } from '../missing';
import styles from './Cake.module.css';
import { CakeActions } from './CakeActions';
import { useCakeHere } from './deleting';
import { KeepPanel } from './KeepPanel';
import { usePrices, type Price } from './prices';
import { TicketButton } from './Ticket';

const TYPES: Record<CakeType, string> = { cheesecake: 'Cheesecake', cake: 'Cake', dessert: 'Dessert' };

export function Cake({ id }: { id: string }) {
  const { costOf } = useWorkspace();
  const cake = useCakeHere(id);
  if (!cake) return <Gone />;
  return costOf(cake).problems.length > 0
    ? <Incomplete cake={cake} cost={costOf(cake)} />
    : <Priced key={cake.id} cake={cake} />;
}

function Gone() {
  if (useContext(BesideList)) return <NothingOpen picture={<CakePicture cake={{ name: '', type: 'cake' }} size={200} />}>This cake isn’t here any more.</NothingOpen>;
  return (
    <Page title="This cake isn’t here any more." back="/" pink>
      <p><Link href="/" className={styles.link}>Cakes</Link></p>
    </Page>
  );
}

/** What the page of every cake has: the drawing, the name and the button. */
const cover = (cake: ShownCake, stopTicket?: () => boolean) => ({
  list: 'cakes',
  id: cake.id,
  title: cake.name,
  subtitle: TYPES[cake.type] + (cake.tinCm === null ? '' : `, ${numberText(cake.tinCm)} cm tin`),
  tint: cakeTint(cake),
  picture: <CakePicture cake={cake} size={262} />,
  back: '/',
  actions: <CakeActions cake={cake} />,
  buttons: (
    <>
      <ButtonLink href={`/cakes/${cake.id}/edit`} icon={Pencil} full>Edit recipe</ButtonLink>
      <TicketButton cake={cake} stop={stopTicket} />
    </>
  ),
});

interface Typed {
  /** Null when the field is empty, which means the suggested price, or when it holds no number. */
  number: Price;
  /** The field holds a number, or nothing. */
  valid: boolean;
  /** The cake as it was when she began. */
  from: ShownCake;
  /** She has left the field with something that can't be a price. */
  wrong: boolean;
}

const isPrice = ({ number, valid }: Typed) => valid && (number === null || canBePrice(number));

function Priced({ cake }: { cake: ShownCake }) {
  const { costOf } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const typing = useTyping();
  const { change } = usePrices();
  const panel = useRef<HTMLElement>(null);

  /** What she types, until she is done. */
  const [typed, setTyped] = useState<Typed | null>(null);
  /** This phone couldn't keep what she types. */
  const [keepOpen, setKeepOpen] = useState(false);
  /** Counts how often her text was replaced by a price. */
  const [resets, setResets] = useState(0);

  // She can't begin without a connection, but always finish, correct or take back what she began.
  // While her session is checked, just after a start, she can type already: it is saved a moment later.
  const readOnly = !canSave && notice !== null && typed === null && cake.after === undefined;
  const price = typed ? typed.number : cake.myPrice;
  const cost = useMemo(() => costOf({ ...cake, myPrice: price }), [costOf, cake, price]);
  /** No result for something that isn't a number, or that she left as a price that can't be. */
  const known = typed === null || (typed.valid && (typed.number ?? 0) >= 0 && !typed.wrong);
  const suggested = costOf(cake).suggestedPrice;
  const round = roundPrice(suggested);

  const onType = (number: Price, valid: boolean) => {
    const from = typed?.from ?? cake;
    setTyped({ number, valid, from, wrong: false });
    setKeepOpen(!typing.keep(from, number));
  };

  /** She is done: saves what she typed, if it is a price and another one than before. */
  const finish = () => {
    if (!typed) return;
    if (!isPrice(typed)) {
      setTyped({ ...typed, wrong: true });
      return;
    }
    const { from, number } = typed;
    // At once: the click that takes her out of the field may take her to the next cake as well.
    now.current.typed = null;
    setTyped(null);
    setKeepOpen(false);
    const same = number === null ? from.myPrice === null : samePrice(number, from.myPrice ?? suggested);
    if (same) typing.drop(from.id);
    else change(from, number);
  };

  /** No ticket with another price than the one she sees in the field. */
  const stopTicket = () => {
    if (!typed || isPrice(typed)) return false;
    setTyped({ ...typed, wrong: true });
    field.current?.focus();
    return true;
  };

  /** Another price takes the place of her text. */
  const dropTyped = () => {
    setTyped(null);
    setKeepOpen(false);
    setResets((count) => count + 1);
    typing.drop(cake.id);
  };

  const choose = (chosen: Price) => {
    dropTyped();
    if (chosen !== cake.myPrice) change(typed?.from ?? cake, chosen);
  };

  const now = useRef({ finish, dropTyped, typed });
  useLayoutEffect(() => { now.current = { finish, dropTyped, typed }; });
  // Going to another page of Fofa is leaving the field, even if the browser doesn't say so. Closing
  // or hiding the app isn't: "7" may be the beginning of "75", and she is asked at the next start.
  // Neither is losing the field because the cake was deleted or changed on another device.
  useLayoutEffect(() => () => {
    const { typed: last, finish: done } = now.current;
    if (last && isPrice(last) && window.location.pathname !== `/cakes/${last.from.id}`) done();
  }, []);

  // Undo for this cake takes the place of what is half typed, whoever has the focus by then.
  const isUndo = (target: EventTarget | null) =>
    target instanceof Element && target.closest<HTMLElement>('[data-undo]')?.dataset.undo === cake.id;
  useEffect(() => {
    const onClick = (event: MouseEvent) => { if (isUndo(event.target) && now.current.typed) now.current.dropTyped(); };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  });

  /** She pressed Undo, which leaves the field. If she slides off it, that was all she did. */
  const waitForUndo = () => {
    const ends = ['pointerup', 'pointercancel', 'focusout'] as const;
    const end = (event: Event) => {
      if (event.type === 'focusout' && !isUndo(event.target)) return;
      ends.forEach((name) => window.removeEventListener(name, end, true));
      // The tap itself comes a moment after the finger lifts.
      window.setTimeout(() => {
        if (now.current.typed && document.activeElement !== field.current) now.current.finish();
      }, 300);
    };
    ends.forEach((name) => window.addEventListener(name, end, true));
  };
  const field = useRef<HTMLInputElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape' || !typed) return;
    // That is all it does: she stays in the field.
    event.preventDefault();
    dropTyped();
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
      {...cover(cake, stopTicket)}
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
            resetKey={resets}
            readOnly={readOnly}
            error={typed?.wrong && (typed.valid ? 'Enter a price above 0 €.' : 'Enter a price like 65,00.')}
            hint={keepOpen && 'Keep Fofa open until it’s saved.'}
            ref={field}
            together={panel}
            onChange={onType}
            // Leaving also puts the keyboard away.
            onKeyDown={onKeyDown}
            onEnter={() => (document.activeElement as HTMLElement).blur()}
            onBlur={(event) => {
              if (isUndo(event.relatedTarget)) waitForUndo();
              else finish();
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
      answer={<KeepPanel ref={panel} price={cost.price} cost={cost.total} known={known} />}
    >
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
function Incomplete({ cake, cost }: { cake: ShownCake; cost: CakeCost }) {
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
