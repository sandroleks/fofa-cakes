import type { ReactNode } from 'react';
import { Link } from 'wouter';
import type { Effect, Effects } from '../../domain/effects';
import { eur } from '../../domain/format';
import { together } from '../../domain/package';
import { isLoss } from '../../domain/price';
import type { ShownCake } from '../../domain/types';
import { cakeTint } from '../../drawings/choose';
import { Button } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Sheet } from '../../ui/Sheet';
import styles from './PriceChanges.module.css';

/** After a change to an ingredient: what it did to her cakes. */
export function PriceChanges({ name, effects, onClose, onUndo }: {
  name: string;
  effects: Effects<ShownCake>;
  onClose: () => void;
  onUndo: () => void;
}) {
  const { prices, keeps, incomplete } = effects;
  return (
    <Sheet
      title={`${together(name)} saved`} open onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" onClick={onUndo}>Undo</Button>
          <Button onClick={onClose} data-autofocus>Done</Button>
        </>
      )}
    >
      {prices.length > 0 && (
        <Group title={prices.length === 1 ? 'New price' : 'New prices'}>
          {prices.map((effect) => <Row key={effect.cake.id} cake={effect.cake}><Amounts {...effect} text={eur} /></Row>)}
        </Group>
      )}
      {keeps.length > 0 && (
        <Group title="You keep" note="Here you chose the price yourself, so it stays.">
          {keeps.map((effect) => <Row key={effect.cake.id} cake={effect.cake}><Amounts {...effect} text={keepText} /></Row>)}
        </Group>
      )}
      {incomplete.length > 0 && (
        <Group title="Needs checking" note={`Until you change the amount of ${name}, there is no price.`}>
          {incomplete.map((cake) => <Row key={cake.id} cake={cake} />)}
        </Group>
      )}
    </Sheet>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h3>{title}</h3>
      {note && <p>{note}</p>}
      <ul>{children}</ul>
    </section>
  );
}

function Row({ cake, children }: { cake: ShownCake; children?: ReactNode }) {
  return (
    <li>
      <Link href={`/cakes/${cake.id}`} className={styles.row}>
        <span className={styles.tile} style={{ background: cakeTint(cake) }}><CakePicture cake={cake} size={52} /></span>
        <span className={styles.text}>
          <span className={styles.name}>{cake.name}</span>{' '}
          {children}
        </span>
      </Link>
    </li>
  );
}

function Amounts({ before, after, text }: Effect<ShownCake> & { text: (amount: number) => string }) {
  return (
    <span className={styles.amounts}>
      {before !== null && <>{text(before)} → </>}
      <strong>{text(after)}</strong>
    </span>
  );
}

/** Under "You keep", a loss is written out. */
const keepText = (amount: number) => (isLoss(amount) ? `you lose ${eur(-amount)}` : eur(amount));
