import { Plus, Search, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { hasSomethingToMove, MoveData, type Moving } from '../../app/MoveData';
import { useAccount, useWorkspace } from '../../data/store';
import { findIn, searchByName } from '../../domain/search';
import type { Cake } from '../../domain/types';
import { Amount } from '../../ui/Amount';
import { IconButton } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Page } from '../../ui/Page';
import { ButtonLink } from '../ButtonLink';
import { Keep } from '../Cake/Keep';
import { usePrices } from '../Cake/prices';
import { MISSING } from '../missing';
import styles from './Cakes.module.css';

/** With more cakes than this the list can be searched. */
const FEW = 8;

export function Cakes({ notice, moving, onMoved }: {
  notice?: ReactNode;
  moving: Moving;
  onMoved: () => Promise<void>;
}) {
  const workspace = useWorkspace();
  const { canSave } = useAccount();
  const [query, setQuery] = useKeptText('find');
  const { cakes } = workspace;
  const empty = cakes.length === 0;
  const searching = cakes.length > FEW;
  const found = searching && query.trim() !== '' ? searchByName(cakes, query) : cakes;
  const offered = hasSomethingToMove(moving, workspace);

  return (
    <Page title="Cakes" pink main actions={!empty && <ButtonLink href="/cakes/new" icon={Plus} className={styles.add}>Add cake</ButtonLink>}>
      {notice && <div className={styles.notice}>{notice}</div>}
      {empty && (
        <section className={styles.empty}>
          {/* With old cakes on the phone, moving them is the first step, so it comes up into sight. */}
          {!offered && <CakePicture cake={{ name: '', type: 'cake' }} size={172} className={styles.picture} />}
          <h2>No cakes yet</h2>
          <p>Add your first cake to see what it costs and what to charge.</p>
          <ButtonLink href="/cakes/new" icon={Plus} full kind={offered ? 'outline' : 'primary'}>Add cake</ButtonLink>
        </section>
      )}
      {searching && <Find text={query} onChange={setQuery} />}
      <ul className={styles.list}>
        {found.map((cake) => <Row key={cake.id} cake={cake} query={searching ? query : ''} />)}
      </ul>
      <p role="status" className={styles.none}>{!empty && found.length === 0 && `No cake matches “${query.trim()}”.`}</p>
      {(empty || offered) && (
        <fieldset disabled={!canSave} className={styles.move}>
          <MoveData workspace={workspace} onMoved={onMoved} state={moving} />
        </fieldset>
      )}
    </Page>
  );
}

function Row({ cake: stored, query }: { cake: Cake; query: string }) {
  const { costOf } = useWorkspace();
  const cake = usePrices().withPrice(stored);
  const cost = costOf(cake);
  const problem = cost.problems[0]?.problem;
  return (
    <li>
      <Link href={`/cakes/${cake.id}`} className={styles.row}>
        <span className={styles.text}>
          <span className={styles.name} data-name><Name name={cake.name} query={query} /></span>
          {problem
            ? <span className={styles.missing}>{MISSING[problem]}</span>
            : <span className={styles.keep}><Keep amount={cost.keep} /></span>}
        </span>
        {!problem && <span className={styles.price}><Amount value={cost.price} /></span>}
      </Link>
    </li>
  );
}

/** While she searches, the part that matches is bold and the rest lighter. */
function Name({ name, query }: { name: string; query: string }) {
  const at = findIn(name, query);
  if (!at) return name;
  return (
    <span className={styles.matched}>
      {name.slice(0, at[0])}<mark>{name.slice(...at)}</mark>{name.slice(at[1])}
    </span>
  );
}

function Find({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.find}>
      <Search aria-hidden size={22} strokeWidth={1.9} />
      <input
        ref={field}
        type="search"
        aria-label="Find a cake"
        placeholder="Find a cake"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        // The results are there already; this puts the keyboard away.
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
      />
      {text !== '' && (
        <IconButton label="Clear search" icon={X} onClick={() => { onChange(''); field.current?.focus(); }} />
      )}
    </div>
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
