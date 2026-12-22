import { Pencil } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { explain, useAccount, useConnection, useWorkspace } from '../../data/store';
import type { CakeCost } from '../../domain/cost';
import { eur, numberText, priceText } from '../../domain/format';
import { readPrice, roundPrice, samePrice } from '../../domain/price';
import type { Cake as CakeData } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Page } from '../../ui/Page';
import { ButtonLink } from '../ButtonLink';
import { MISSING } from '../missing';
import styles from './Cake.module.css';
import { PriceBar } from './PriceBar';
import { PriceField } from './PriceField';
import { usePrices } from './prices';

export function Cake({ id }: { id: string }) {
  const { cakes, costOf } = useWorkspace();
  const cake = cakes.find((item) => item.id === id);
  if (!cake) return <Gone />;
  return (
    <Around cake={cake}>
      {costOf(cake).problems.length > 0
        ? <Missing cost={costOf(cake)} />
        : <Price key={cake.id} cake={cake} />}
      <div className={styles.bottom}>
        <div className={styles.buttons}>
          <ButtonLink href={`/cakes/${cake.id}/edit`} icon={Pencil} full>Edit recipe</ButtonLink>
        </div>
      </div>
    </Around>
  );
}

function Gone() {
  return (
    <Page title="This cake isn’t here any more." back="/" pink>
      <p><Link href="/" className={styles.link}>Cakes</Link></p>
    </Page>
  );
}

/** Above this many letters a name gets the full width, and the picture less. */
const LONG = 30;

/** The header with the name, the tin and the picture. */
function Around({ cake, children }: { cake: CakeData; children: ReactNode }) {
  return (
    <div className={cake.name.length > LONG ? `${styles.screen} ${styles.long}` : styles.screen}>
      <Page title={cake.name} back="/" pink>
        <div className={styles.under}>
          {cake.tinCm !== null && <p>{numberText(cake.tinCm)} cm tin</p>}
          <CakePicture cake={cake} size={168} className={styles.picture} />
        </div>
        <div className={styles.content}>{children}</div>
      </Page>
    </div>
  );
}

interface Typed {
  text: string;
  /** The cake as it was when she began. */
  from: CakeData;
  /** She has left the field: the text is to be saved, or can't be. */
  left: boolean;
}

function Price({ cake }: { cake: CakeData }) {
  const { costOf } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const { withPrice, type, change } = usePrices();
  const field = useRef<HTMLInputElement>(null);
  /** Her text, until it is on its way. */
  const [typed, setTyped] = useState<Typed | null>(null);

  // Just after a start, while her session is checked, she can type already: it is saved a moment later.
  const readOnly = !canSave && notice !== null;
  const invalid = typed !== null && typed.left && readPrice(typed.text) === null;
  const waits = typed !== null && typed.left && !invalid;
  const error = invalid ? 'Enter a price above 0 €.' : waits && readOnly ? explain(new Error('offline')) : '';

  const cost = costOf(withPrice(cake));
  const suggested = cost.suggestedPrice;
  // The buttons compare with the price she had, so they don't come and go with each digit.
  const settled = typed ? cake.myPrice : withPrice(cake).myPrice;
  const isSuggested = error === '' && (settled === null || samePrice(settled, suggested));
  const round = roundPrice(suggested);

  const onType = (text: string) => {
    setTyped({ text, from: typed?.from ?? cake, left: false });
    const next = readPrice(text);
    // "0" is on the way to "0,90". Anything else that isn't a price changes nothing.
    type(cake, next ? next.price : /^\s*0+[.,]?0*$/.test(text) ? 0 : undefined);
  };

  /** Saves what she typed, if it is a price and another one than before. */
  const finish = () => {
    if (!typed) return;
    const next = readPrice(typed.text);
    if (!next || !canSave) {
      if (!next) type(cake, undefined);
      setTyped({ ...typed, left: true });
      return;
    }
    setTyped(null);
    const before = typed.from.myPrice;
    const same = next.price === null ? before === null : samePrice(next.price, before ?? suggested);
    if (same) type(cake, undefined);
    else change(typed.from, next.price);
  };

  const choose = (price: number | null) => {
    const from = typed?.from ?? cake;
    if (canSave) {
      setTyped(null);
      change(from, price);
    } else {
      setTyped({ text: price === null ? '' : priceText(price), from, left: true });
      type(cake, price);
    }
    // Once the text above is gone, so that leaving the field saves nothing more.
    queueMicrotask(() => field.current?.blur());
  };

  // Leaving the screen is leaving the field, even if the browser doesn't say so.
  const leaving = useRef(() => {});
  useLayoutEffect(() => {
    leaving.current = () => {
      if (!typed) return;
      const next = readPrice(typed.text);
      if (!next) type(cake, undefined);
      // Without a connection this says that it wasn't saved.
      else if (!canSave) change(typed.from, next.price);
      else finish();
    };
  });
  useLayoutEffect(() => () => leaving.current(), []);

  useEffect(() => {
    if (!canSave || !waits) return;
    // A moment later: useSave hears about the connection after this screen does.
    const timer = window.setTimeout(finish);
    return () => window.clearTimeout(timer);
  });

  return (
    <>
      <section className={styles.price}>
        <PriceField
          ref={field}
          label="What will you charge?"
          text={typed?.text ?? priceText(cost.price)}
          placeholder={priceText(suggested)}
          error={error}
          readOnly={readOnly}
          onType={onType}
          onLeave={finish}
        />
        {/* A button here must not make the field save what is typed before its own price is set. */}
        <div className={styles.suggestion} onMouseDown={(event) => event.preventDefault()}>
          <p>
            {isSuggested
              ? 'This is the suggested price.'
              : <>Suggested: <span className={styles.amount}>{eur(suggested)}</span></>}
          </p>
          <div className={styles.chips}>
            {!isSuggested && (
              <Button kind="outline" className={styles.chip} disabled={readOnly} onClick={() => choose(null)}>Use this</Button>
            )}
            {round !== null && (settled === null || !samePrice(settled, round)) && (
              <Button kind="outline" className={styles.chip} disabled={readOnly} onClick={() => choose(round)}>
                {`Round to ${numberText(round)} €`}
              </Button>
            )}
          </div>
        </div>
        <PriceBar price={cost.price} total={cost.total} />
      </section>
      <Costs cake={cake} cost={cost} />
    </>
  );
}

function Costs({ cake, cost }: { cake: CakeData; cost: CakeCost }) {
  const rows: [string, number][] = [
    ['Ingredients', cost.ingredients],
    ['Box and energy', cake.box + cake.energy],
    ...(cake.delivery > 0 ? [['Delivery', cake.delivery] as [string, number]] : []),
    [`Your time, ${numberText(cake.labourHours)} h`, cost.labour],
  ];
  return (
    <section className={styles.costs} aria-label="Costs">
      <dl>
        {rows.map(([name, amount]) => (
          <div key={name}><dt>{name}</dt><dd>{eur(amount)}</dd></div>
        ))}
        <div className={styles.total}><dt>Total cost</dt><dd>{eur(cost.total)}</dd></div>
      </dl>
      <p className={styles.note}>Your time is already counted in the costs.</p>
    </section>
  );
}

/** Instead of a price: what to complete, ingredient by ingredient. */
function Missing({ cost }: { cost: CakeCost }) {
  const { ingredient } = useWorkspace();
  return (
    <section className={styles.missing}>
      <h2>No price yet</h2>
      <p>Complete the recipe to see what this cake costs and what to charge.</p>
      <ul>
        {cost.lines.map(({ line, problem }, index) => problem && (
          <li key={index}>
            <span className={styles.what}>
              {(line.ingredientId !== null && ingredient(line.ingredientId)?.name) || `Ingredient ${index + 1}`}
            </span>
            <span>{MISSING[problem]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
