// The screen for a new cake and for the recipe of one she has. It decides what the form opens
// with: the stored cake, or her unsaved version of it, which it offers first.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Link } from 'wouter';
import type { Draft } from '../../data/drafts';
import { useAccount, useConnection, useSave, useWorkspace } from '../../data/store';
import { newCake } from '../../domain/recipe';
import type { Cake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Card } from '../../ui/Card';
import { Page } from '../../ui/Page';
import { useToast } from '../../ui/Toast';
import styles from './EditCake.module.css';
import { isOlder } from './editing';
import { Editor, type Start } from './Editor';
import { editingId, noteEditing, onOpening, reopen, takeOpening, type Opening } from './opening';
import { dropUnfinished, readUnfinished, twins, unfinishedOnly } from './useDraft';

/** `id`: of a cake she has. Without it, a new one. */
export function EditCake({ id: known }: { id?: string }) {
  const { account, canSave } = useAccount();
  const { cakes, settings } = useWorkspace();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [id, setId] = useState(() => known ?? editingId() ?? crypto.randomUUID());
  /** She asked for her unsaved version, so she isn't asked again. */
  const [direct, setDirect] = useState<Opening | null>(null);
  const [begun, setBegun] = useState<{ start: Start; turn: number } | null>(null);
  const begin = (start: Start) => setBegun((now) => ({ start, turn: (now?.turn ?? 0) + 1 }));
  const findStored = useCallback((cakeId: string) => cakes.find((cake) => cake.id === cakeId), [cakes]);
  const baseOf = (cakeId: string): Cake => findStored(cakeId) ?? newCake(cakeId, settings);

  useEffect(() => {
    let left = false;
    void readUnfinished(account.id).then((found) => { if (!left) setDrafts(found); });
    return () => { left = true; };
  }, [account.id]);

  useLayoutEffect(() => {
    const look = () => {
      const opening = takeOpening(known);
      if (!opening) return;
      setId(opening.id);
      if (opening.cake) begin({ cake: opening.cake, base: baseOf(opening.id), source: 'edit', unsaved: true });
      else setDirect(opening);
    };
    look();
    return onOpening(look);
    // Only when it opens, and when she is sent here again.
  }, [known]);
  const shownId = begun?.start.cake.id ?? id;
  useLayoutEffect(() => { if (known === undefined) noteEditing(shownId); }, [known, shownId]);

  if (begun) return <Editor key={begun.turn} start={begun.start} />;

  const title = known === undefined ? 'New cake' : 'Edit recipe';
  const back = known === undefined ? '/' : `/cakes/${known}`;
  // For a moment, in the shape of the form.
  if (!drafts) return <Page title={title} cancel={back} pink edge actions={<Button disabled>Save</Button>} />;

  const stored = findStored(id);
  const open = unfinishedOnly(drafts, cakes, settings).filter(({ cake }) => (known === undefined
    ? cake.version === 0 && !findStored(cake.id)
    : cake.id === known));
  // The one she was in before a reload comes first.
  const offered = open.find(({ cake }) => cake.id === id) ?? open[0];
  const goOn = ({ cake, source }: Draft) => begin({
    cake, source, base: baseOf(cake.id), unsaved: true,
    // The saver names the draft of a change that failed after it.
    failed: drafts.some((draft) => draft.source === cake.after) ? cake.after : undefined,
  });

  if (offered) {
    const older = isOlder(offered, findStored(offered.cake.id));
    // A cake that was never saved is only this draft: whoever opens it by its address wants it.
    const only = known !== undefined && !stored && offered.cake.version === 0;
    if (only || (direct && offered.cake.id === direct.id && !(older && 'asks' in direct && direct.asks))) {
      goOn(offered);
      return null;
    }
    const discard = () => {
      const { cake } = offered;
      const gone = twins(offered, drafts);
      setDrafts(drafts.filter((draft) => !gone.includes(draft)));
      for (const draft of gone) {
        // The version of a change that failed also waits in a message.
        if (draft.source !== 'edit') void save.giveUp(draft.cake);
        void dropUnfinished(account.id, draft.cake, draft.source);
      }
      if (known === undefined) setId(crypto.randomUUID());
      toast({ text: 'Changes discarded', about: cake.id, undo: () => reopen(cake) });
    };
    return (
      <Page title={title} back={back} pink edge>
        <Offer
          draft={offered} older={older} onContinue={() => goOn(offered)} onDiscard={discard}
          onAnother={known === undefined ? () => begin(empty()) : undefined}
        />
      </Page>
    );
  }

  function empty(): Start {
    const cake = newCake(offered ? crypto.randomUUID() : id, settings);
    return { cake, base: cake, source: 'edit', unsaved: false };
  }

  if (known !== undefined && !stored) {
    return (
      <Page title="This cake isn’t here any more." back="/" pink>
        <p><Link href="/" className={styles.link}>Cakes</Link></p>
      </Page>
    );
  }
  // She only starts with a connection. What she has begun she can always go on with.
  if (!canSave && notice !== null) {
    return (
      <Page title={title} back={back} pink edge>
        <Card large className={styles.offer}>
          <CakePicture cake={stored ?? { name: '', type: 'cake' }} size={150} />
          <p>{known === undefined ? 'You can add a cake as soon as you’re online again.' : 'You can edit this recipe as soon as you’re online again.'}</p>
        </Card>
      </Page>
    );
  }
  begin(stored ? { cake: stored, base: stored, source: 'edit', unsaved: false } : empty());
  return null;
}

const days = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

/** "today at 14:05", or "20 December at 14:05" */
function when(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toDateString() === new Date().toDateString() ? 'today' : `on ${days.format(date)}`;
  return `${day} at ${time.format(date)}`;
}

function Offer({ draft: { cake, changedAt }, older, onContinue, onDiscard, onAnother }: {
  draft: Draft;
  older: boolean;
  onContinue: () => void;
  onDiscard: () => void;
  onAnother?: () => void;
}) {
  const count = cake.lines.length;
  return (
    <Card large className={styles.offer}>
      <CakePicture cake={cake} size={150} />
      <h2>You have unsaved changes to {cake.name.trim() || 'a new cake'}</h2>
      <p>Made {when(changedAt)}, with {count === 1 ? '1 ingredient' : `${count} ingredients`}.</p>
      {older && <p className={styles.older}>The cake was changed after that. If you save this version, you choose which one to keep.</p>}
      <div className={styles.answers}>
        <Button full onClick={onContinue}>Continue</Button>
        <Button full kind="outline" onClick={onDiscard}>Discard</Button>
        {onAnother && <Button full kind="quiet" onClick={onAnother}>Start another cake</Button>}
      </div>
    </Card>
  );
}
