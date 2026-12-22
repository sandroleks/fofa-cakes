import { Plus } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { hasSomethingToMove, MoveData, type Moving } from '../../app/MoveData';
import { useAccount, useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import { isLoss, keptShare, shownKeep } from '../../domain/price';
import { findIn, searchByName } from '../../domain/search';
import type { CakeType, ShownCake } from '../../domain/types';
import { cakeTint } from '../../drawings/choose';
import { Button, ButtonLink } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Card, CardLink } from '../../ui/Card';
import { FilterRow } from '../../ui/Chip';
import { MOVES, useOpened } from '../../ui/opened';
import { Page } from '../../ui/Page';
import { SearchField } from '../../ui/SearchField';
import { Keep } from '../Cake/Keep';
import { usePrices } from '../Cake/prices';
import { MISSING } from '../missing';
import styles from './Cakes.module.css';

/** With more cakes than this the list can be searched. */
const FEW = 8;

const TYPES: { value: CakeType; text: string }[] = [
  { value: 'cheesecake', text: 'Cheesecakes' },
  { value: 'cake', text: 'Cakes' },
  { value: 'dessert', text: 'Desserts' },
];
type Filter = CakeType | 'all';
/** The filter in use stays while the app is open. */
let kept: Filter = 'all';

export function Cakes({ notice, moving, onMoved }: {
  notice?: ReactNode;
  moving: Moving;
  onMoved: () => Promise<void>;
}) {
  const workspace = useWorkspace();
  const { canSave } = useAccount();
  const { costOf } = workspace;
  const { withPrice } = usePrices();
  const [query, setQuery] = useKeptText('find');
  const [chosen, setChosen] = useState(kept);
  const [opened, open] = useOpened();
  const cakes = workspace.cakes.map(withPrice);

  const types = TYPES.filter(({ value }) => cakes.some((cake) => cake.type === value));
  const filter = types.length > 1 && types.some(({ value }) => value === chosen) ? chosen : 'all';
  const choose = (next: Filter) => {
    kept = next;
    setChosen(next);
  };
  const searching = cakes.length > FEW;
  const text = searching ? query.trim() : '';
  const ofType = filter === 'all' ? cakes : cakes.filter((cake) => cake.type === filter);
  const found = text === '' ? ofType : searchByName(ofType, text);

  const empty = cakes.length === 0;
  const offered = hasSomethingToMove(moving, workspace);
  const search = searching && <SearchField label="Find a cake" value={query} onChange={setQuery} />;
  const filters = types.length > 1 && (
    <FilterRow label="Show" options={[{ value: 'all', text: 'All' }, ...types]} value={filter} onChange={choose} />
  );
  const none = filter === 'all' ? `No cake matches “${text}”.`
    : `No ${filter} matches “${text}”.`;

  return (
    <Page
      title="Cakes" pink main wide
      actions={!empty && <ButtonLink href="/cakes/new" icon={Plus}>Add cake</ButtonLink>}
      tools={filters && search}
      edge={filters || (search && <div className={styles.search}>{search}</div>) || !notice}
    >
      {notice && <div className={styles.notice}>{notice}</div>}
      {empty && <Empty offered={offered} />}
      {!empty && (
        <ul className={styles.list} style={{ '--amounts': `${widest(found, costOf)}em` } as CSSProperties}>
          {found.map((cake) => (
            <Row key={cake.id} cake={cake} query={text} opened={cake.id === opened} onOpen={() => open(cake.id)} />
          ))}
        </ul>
      )}
      <div role="status">
        {!empty && found.length === 0 && (
          <div className={styles.none}>
            <CakePicture cake={{ name: '', type: filter === 'all' ? 'cake' : filter }} size={132} />
            <p>{none}</p>
            <Button kind="outline" onClick={() => { choose('all'); setQuery(''); }}>Show all</Button>
          </div>
        )}
      </div>
      {(empty || offered) && (
        <fieldset disabled={!canSave} className={styles.move}>
          <Card large><MoveData workspace={workspace} onMoved={onMoved} state={moving} /></Card>
        </fieldset>
      )}
    </Page>
  );
}

function Empty({ offered }: { offered: boolean }) {
  return (
    <Card large className={styles.empty}>
      {/* With old cakes on the phone, moving them is the first step, so it comes up into sight. */}
      <div className={offered ? `${styles.stage} ${styles.low}` : styles.stage}>
        <CakePicture cake={{ name: '', type: 'cake' }} size={offered ? 132 : 232} />
      </div>
      <h2>No cakes yet</h2>
      <p>Add your first cake to see what it costs and what to charge.</p>
      <ButtonLink href="/cakes/new" icon={Plus} full kind={offered ? 'outline' : 'primary'}>Add cake</ButtonLink>
    </Card>
  );
}

function Row({ cake, query, opened, onOpen }: { cake: ShownCake; query: string; opened: boolean; onOpen: () => void }) {
  const cost = useWorkspace().costOf(cake);
  const problem = cost.problems[0]?.problem;
  const keep = shownKeep(cost.price, cost.total);
  return (
    <li>
      <CardLink href={`/cakes/${cake.id}`} className={styles.card} onClick={onOpen}>
        <span className={styles.tile} style={{ background: cakeTint(cake), ...(opened && MOVES.tint) }}>
          <span style={opened ? MOVES.picture : undefined}><CakePicture cake={cake} size={88} /></span>
        </span>
        <span className={styles.text}>
          <span className={styles.name} data-name>
            <span style={opened ? MOVES.title : undefined}><Name name={cake.name} query={query} /></span>
          </span>
          <span className={styles.amounts}>
            {problem ? <span className={styles.missing}>{MISSING[problem]}</span> : <Keep amount={keep} />}{' '}
            {!problem && <span className={styles.price} data-price>{eur(cost.price)}</span>}
          </span>
          <Bar share={problem ? null : keptShare(cost.price, cost.total)} loss={isLoss(keep)} />
        </span>
      </CardLink>
    </li>
  );
}

/** The price split into what the cake costs and what she keeps. Empty while there is no price. */
function Bar({ share, loss }: { share: number | null; loss: boolean }) {
  if (share === null) return <span className={styles.bar} aria-hidden="true" />;
  return (
    <span className={styles.bar} data-share aria-hidden="true">
      <span className={styles.cost} style={{ flexGrow: loss ? 1 : 1 - share }} />
      <span className={styles.kept} style={{ flexGrow: loss ? 0 : share, marginLeft: loss || share === 0 ? 0 : 3 }} />
    </span>
  );
}

/** Letter widths of Figtree in em of the page's text, for "You keep 24,34 €" (16 px, 600) and "64,89 €" (22 px, 800). */
const KEEP = { words: 4.12, digit: 0.592, rest: 1.1 };
const PRICE = { digit: 0.824, rest: 1.58 };
const digits = (value: number) => eur(value).replace(/\D/g, '').length;

/**
 * How wide the longest amounts are, in em of the page's text. All drawings make the same room for
 * them, so that names and amounts line up from card to card. Should it not fit, the price wraps.
 */
function widest(cakes: readonly ShownCake[], costOf: ReturnType<typeof useWorkspace>['costOf']): number {
  return cakes.reduce((most, cake) => {
    const { price, total, problems } = costOf(cake);
    if (problems.length > 0) return most;
    const keep = KEEP.words + digits(shownKeep(price, total)) * KEEP.digit + KEEP.rest;
    return Math.max(most, keep + 0.55 + digits(price) * PRICE.digit + PRICE.rest);
  }, 0);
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

/** Text that is still there when she comes back to this screen, and gone when she opens it anew. */
function useKeptText(name: string): [string, (text: string) => void] {
  const [text, setText] = useState(() => String((history.state as Record<string, unknown> | null)?.[name] ?? ''));
  return [text, (next) => {
    setText(next);
    history.replaceState({ ...(history.state as object | null), [name]: next }, '');
  }];
}
