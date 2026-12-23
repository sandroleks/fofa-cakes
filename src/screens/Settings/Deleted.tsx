// What she deleted in the last 30 days, the newest first. Nothing is ever erased; this is the way back.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { deletedCakes, type DeletedCake } from '../../data/changes';
import { supabase } from '../../data/client';
import type { Kind } from '../../data/layers';
import { withLimit } from '../../data/limit';
import { useAccount, useConnection, useSave, useSaveState, useWorkspace } from '../../data/store';
import { together } from '../../domain/package';
import { Button } from '../../ui/Button';
import { CakePicture, CakeTile } from '../../ui/CakePicture';
import { Card } from '../../ui/Card';
import { IngredientTile } from '../../ui/IngredientTile';
import { Page } from '../../ui/Page';
import { rowMoves, useRows } from '../../ui/rows';
import { About, useToast } from '../../ui/Toast';
import styles from './Deleted.module.css';

/** What is on this phone shows without the rest after this long, and then it gives up, in ms. */
const SLOW = 1000;
const LIMIT = 8000;

const DAY = 24 * 60 * 60 * 1000;

interface Gone {
  kind: Kind;
  id: string;
  name: string;
  deletedAt: string;
  cake?: DeletedCake;
}

/** "today", "yesterday", "5 days ago": by the calendar, as she counts. */
function when(at: string): string {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(Date.parse(at))) / DAY);
  if (days <= 0) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function Deleted() {
  const { cakes, ingredients } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const { kind: saving } = useSaveState();
  const save = useSave();
  const toast = useToast();
  /** Null until they have been read. */
  const [found, setFound] = useState<DeletedCake[] | null>(null);
  /** Of these, the ones this phone hasn't heard about yet. */
  const [stale, setStale] = useState<ReadonlySet<string>>(new Set());
  const latest = useRef(cakes);
  useLayoutEffect(() => { latest.current = cakes; });
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState(false);
  /** Brought back just now: they leave the list at once. */
  const [back, setBack] = useState<ReadonlySet<string>>(new Set());

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW);
    return () => clearTimeout(timer);
  }, []);

  const load = useCallback(async () => {
    const loading = deletedCakes(supabase).then((all) => {
      // Also when it comes after all. One that another device deleted may still be here.
      const here = new Set(latest.current.map(({ id }) => id));
      setStale(new Set(all.filter(({ id }) => here.has(id)).map(({ id }) => id)));
      setFound(all);
      setFailed(false);
      return true;
    });
    if (!(await withLimit(loading, false, LIMIT))) setFailed(true);
  }, []);
  // Again once a change of hers has arrived: it may be a cake she has just deleted.
  const settled = saving !== 'saving';
  useEffect(() => { if (settled) void load(); }, [settled, load]);

  const rows = useMemo<Gone[]>(() => {
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    const here = new Set(cakes.map(({ id }) => id));
    return [
      ...(found ?? []).filter(({ id }) => !here.has(id) || stale.has(id)).map((cake) => ({ kind: 'cakes' as const, id: cake.id, name: cake.name, deletedAt: cake.deletedAt, cake })),
      ...ingredients.filter((item) => item.deletedAt !== null && Date.parse(item.deletedAt) >= Date.parse(since))
        .map((item) => ({ kind: 'ingredients' as const, id: item.id, name: item.name, deletedAt: item.deletedAt! })),
    ].filter(({ id }) => !back.has(id)).sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt));
  }, [found, stale, cakes, ingredients, back]);

  const list = useRows<HTMLUListElement>(rows.map(({ id }) => id));

  const putBack = (id: string, isBack: boolean) => {
    rowMoves(id);
    setBack((now) => {
      const next = new Set(now);
      if (isBack) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const restore = ({ kind, id, name }: Gone) => {
    putBack(id, true);
    const withdraw = toast({
      text: <About name={name}> restored</About>,
      about: id,
      undo: () => {
        putBack(id, false);
        void save.remove(kind, id);
      },
    });
    void save.restore(kind, id).then((outcome) => {
      if (outcome.kind === 'saved' || outcome.kind === 'waiting') return;
      // The app says that it couldn't.
      withdraw();
      putBack(id, false);
    });
  };

  const offline = !canSave && notice !== null;
  const waiting = found === null && !failed;
  const ready = !waiting || (slow && rows.length > 0);
  return (
    <Page title="Recently deleted" back="/settings" pink edge>
      {!ready && <p className={styles.loading}>Loading…</p>}
      {found !== null && rows.length === 0 && !failed && (
        <Card large className={styles.empty}>
          <div className={styles.stage}><CakePicture cake={{ name: '', type: 'cake' }} size={190} /></div>
          <p>Nothing was deleted in the last 30 days.</p>
        </Card>
      )}
      {ready && rows.length > 0 && (
        <ul ref={list} className={styles.list}>
          {rows.map((row) => (
            <li key={row.id}>
              <Card className={styles.row}>
                {row.cake ? <CakeTile cake={row.cake} size={60} /> : <IngredientTile ingredient={row} size={60} />}
                <span className={styles.text}>
                  <span className={styles.name}>{together(row.name)}</span>{' '}
                  <span className={styles.when}>Deleted {when(row.deletedAt)}</span>
                </span>
                <Button kind="quiet" className={styles.restore} disabled={offline} aria-label={`Restore ${row.name}`} onClick={() => restore(row)}>
                  Restore
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <div role="status">
        {ready && waiting && <p className={styles.still}>Looking for your deleted cakes…</p>}
        {failed && (
          <div className={styles.failed}>
            <p>Couldn’t load your deleted cakes.</p>
            <Button
              kind="outline" busy={trying && 'Trying…'}
              onClick={() => {
                setTrying(true);
                void load().finally(() => setTrying(false));
              }}
            >
              Try again
            </Button>
          </div>
        )}
      </div>
    </Page>
  );
}
