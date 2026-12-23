import { Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import { isLoss, keptShare, shownKeep } from '../../domain/price';
import { searchByName } from '../../domain/search';
import type { CakeType, ShownCake } from '../../domain/types';
import { cakeTint } from '../../drawings/choose';
import { Button, ButtonLink } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Card } from '../../ui/Card';
import { CardList, CardRow } from '../../ui/CardRow';
import { FilterRow } from '../../ui/Chip';
import { useOpened, type Moves } from '../../ui/opened';
import { Name } from '../../ui/Name';
import { Page } from '../../ui/Page';
import { useRows } from '../../ui/rows';
import { SearchField } from '../../ui/SearchField';
import { ListSide } from '../../ui/Sides';
import { useKeptText } from '../../ui/useKeptText';
import { Keep } from '../Cake/Keep';
import { useUnfinished } from '../EditCake/useDraft';
import { MISSING } from '../missing';
import { CopyReminder } from '../Settings/CopyReminder';
import styles from './Cakes.module.css';
import { useListPlace } from './place';

/** With more cakes than this the list can be searched. */
const FEW = 8;

const TYPES: { value: CakeType; text: string }[] = [
  { value: 'cheesecake', text: 'Cheesecakes' },
  { value: 'cake', text: 'Cakes' },
  { value: 'dessert', text: 'Desserts' },
];
type Filter = CakeType | 'all';
/** The filter in use stays while the app is open, also when it moves to a new version. */
const FILTER = 'fofa-filter';
let kept = readFilter();

function readFilter(): Filter {
  try {
    return TYPES.find(({ value }) => value === sessionStorage.getItem(FILTER))?.value ?? 'all';
  } catch {
    return 'all'; // storage refused
  }
}

function keepFilter(filter: Filter) {
  kept = filter;
  try {
    sessionStorage.setItem(FILTER, filter);
  } catch {
    // Storage refused: it stays as long as this page does.
  }
}

/** `beside`: on a wide screen the cake `open` stands beside it, or an empty place. */
export function Cakes({ open: opened, beside }: { open?: string; beside: boolean }) {
  const { cakes } = useWorkspace();
  const [query, setQuery] = useKeptText('find');
  const [chosen, setChosen] = useState(kept);
  const { open, moves } = useOpened('cakes');
  const unfinished = useUnfinished();

  const types = TYPES.filter(({ value }) => cakes.some((cake) => cake.type === value));
  const filter = types.length > 1 && types.some(({ value }) => value === chosen) ? chosen : 'all';
  const choose = (next: Filter) => {
    keepFilter(next);
    setChosen(next);
  };
  const searching = cakes.length > FEW;
  const text = searching ? query.trim() : '';
  const ofType = filter === 'all' ? cakes : cakes.filter((cake) => cake.type === filter);
  const found = text === '' ? ofType : searchByName(ofType, text);

  const rows = useRows<HTMLUListElement>([...unfinished.fresh, ...found].map(({ id }) => id));

  const pane = useRef<HTMLDivElement>(null);
  useListPlace(pane, { beside, ready: unfinished.ready, open: opened, searching: text !== '', filtering: filter !== 'all' });
  // What she looks for goes along to the next cake, as the list does.
  useLayoutEffect(() => { if (beside) setQuery(query); }, [opened]);

  const empty = cakes.length === 0 && unfinished.fresh.length === 0;
  const search = searching && <SearchField label="Find a cake" value={query} onChange={setQuery} />;
  const filters = types.length > 1 && (
    <FilterRow label="Show" options={[{ value: 'all', text: 'All' }, ...types]} value={filter} onChange={choose} />
  );
  const none = filter === 'all' ? `No cake matches “${text}”.`
    : `No ${filter} matches “${text}”.`;

  return (
    <ListSide ref={pane} both={beside}>
      <Page
        title="Cakes" pink main wide aside={beside && cakes.some(({ id }) => id === opened)}
        actions={!empty && <ButtonLink href="/cakes/new" icon={Plus}>Add cake</ButtonLink>}
        tools={filters && search}
        edge={filters || (search && <div className={styles.search}>{search}</div>) || true}
      >
        {unfinished.ready && empty && <Empty />}
        {unfinished.ready && !empty && (
          <CardList ref={rows}>
            {/* Never saved: first, whatever she looks for. */}
            {unfinished.fresh.map((cake) => (
              <CardRow
                key={cake.id} href={`/cakes/${cake.id}/edit`} name={cake.name.trim() || 'New cake'} tint={cakeTint(cake)}
                picture={<CakePicture cake={cake} size={88} />} note={<span className={styles.unsaved}>Unsaved changes</span>}
              />
            ))}
            {found.map((cake) => (
              <Row key={cake.id} cake={cake} query={text} unsaved={unfinished.has(cake.id)}
                // Beside its card the cake's page is simply there.
                moves={beside ? undefined : moves(cake.id)} current={cake.id === opened} onOpen={() => open(cake.id)} />
            ))}
          </CardList>
        )}
        <div role="status">
          {cakes.length > 0 && found.length === 0 && (
            <div className={styles.none}>
              <CakePicture cake={{ name: '', type: filter === 'all' ? 'cake' : filter }} size={132} />
              <p>{none}</p>
              <Button kind="outline" onClick={() => { choose('all'); setQuery(''); }}>Show all</Button>
            </div>
          )}
        </div>
        <CopyReminder />
      </Page>
    </ListSide>
  );
}

function Empty() {
  return (
    <Card large className={styles.empty}>
      <div className={styles.stage}><CakePicture cake={{ name: '', type: 'cake' }} size={232} /></div>
      <h2>No cakes yet</h2>
      <p>Add your first cake to see what it costs and what to charge.</p>
      <ButtonLink href="/cakes/new" icon={Plus} full>Add cake</ButtonLink>
    </Card>
  );
}

function Row({ cake, query, unsaved, moves, current, onOpen }: {
  cake: ShownCake;
  query: string;
  /** She has begun to change it, and hasn't saved that. */
  unsaved: boolean;
  moves?: Moves;
  /** It is open beside the list. */
  current: boolean;
  onOpen: () => void;
}) {
  const cost = useWorkspace().costOf(cake);
  const problem = cost.problems[0]?.problem;
  const keep = shownKeep(cost.price, cost.total);
  return (
    <CardRow
      href={`/cakes/${cake.id}`}
      onOpen={onOpen}
      moves={moves}
      current={current}
      name={cake.name}
      shownName={<Name name={cake.name} query={query} />}
      tint={cakeTint(cake)}
      picture={<CakePicture cake={cake} size={88} />}
      note={unsaved ? <span className={styles.unsaved}>Unsaved changes</span>
        : problem ? <span className={styles.missing}>{MISSING[problem]}</span> : <Keep amount={keep} />}
      value={!problem && eur(cost.price)}
      footer={<Bar share={problem ? null : keptShare(cost.price, cost.total)} loss={isLoss(keep)} />}
    />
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
