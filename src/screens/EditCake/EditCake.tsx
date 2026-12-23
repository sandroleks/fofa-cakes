// The screen for a new cake and for the recipe of one she has. It decides what the form opens
// with: the stored cake, or her unsaved version of it, which it offers first.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import type { Draft } from '../../data/drafts';
import { useAccount, useConnection, useSave, useWorkspace } from '../../data/store';
import type { Cake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Card } from '../../ui/Card';
import { Page } from '../../ui/Page';
import { useNewsRead, useToast } from '../../ui/Toast';
import { useWide } from '../../ui/wide';
import styles from './EditCake.module.css';
import { Editor } from './Editor';
import { isNewer } from './editing';
import { editingId, forgetSearch, noteEditing, onOpening, reopen, takeOpening, type Opening } from './opening';
import { dropUnfinished, readUnfinished, twins } from './useDraft';
import type { Start } from './useRecipe';
import { emptyStart, goOnWith, whatToOpen, type Decision, type Situation } from './whatToOpen';

/** `id`: of a cake she has. Without it, a new one. */
export function EditCake({ id: known }: { id?: string }) {
  const { account, canSave } = useAccount();
  const { cakes, settings } = useWorkspace();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const newsRead = useNewsRead();
  const wide = useWide();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [id, setId] = useState(() => known ?? editingId() ?? crypto.randomUUID());
  /** For a new cake when `id` is taken. */
  const [spare] = useState(() => crypto.randomUUID());
  /** She asked for her unsaved version, so she isn't asked again. */
  const [direct, setDirect] = useState<Opening | null>(null);
  /** What the open form began with. It stays open, whatever changes around it. */
  const [begun, setBegun] = useState<Start | null>(null);
  const [turn, setTurn] = useState(0);
  /** Goes up to read the drafts again. */
  const [looks, setLooks] = useState(0);
  /** What the open form holds, if it isn't saved. */
  const unsaved = useRef<Cake | null>(null);

  const situation: Situation = {
    drafts, cakes, settings, known, id, spare, noted: editingId(), direct, mayStart: canSave || notice === null,
  };
  const begin = (start: Start) => {
    setBegun(start);
    setTurn(turn + 1);
  };

  useEffect(() => {
    let left = false;
    void readUnfinished(account.id).then((found) => { if (!left) setDrafts(found); });
    return () => { left = true; };
  }, [account.id, looks]);

  // "Lemon cake saved" is about the cake before this one.
  useEffect(newsRead, [newsRead]);

  const stays = () => toast({ text: 'You’ve changed this cake again since. That stays.' });
  const take = useRef<(opening: Opening) => void>(() => {});
  useLayoutEffect(() => {
    take.current = (opening) => {
      if (begun && opening.cake) {
        if (unsaved.current && isNewer(unsaved.current, opening)) return stays();
        const decision = whatToOpen({ ...situation, drafts: [], direct: opening });
        if (decision.kind === 'form') begin(decision.start);
      } else {
        setId(opening.id);
        setDirect(opening);
        // The drafts as they are now: something may have failed since.
        setBegun(null);
        setDrafts(null);
        setLooks(looks + 1);
      }
    };
  });
  useLayoutEffect(() => {
    const look = () => {
      const opening = takeOpening(known);
      if (opening) take.current(opening);
    };
    look();
    return onOpening(look);
  }, [known]);

  const decision: Decision = begun ? { kind: 'form', start: begun } : whatToOpen(situation);
  const stayed = decision.kind === 'offer' && decision.stays;
  useEffect(() => { if (stayed) stays(); }, [stayed]);
  const isOpen = decision.kind === 'form';
  const shownId = isOpen ? decision.start.cake.id : id;
  useLayoutEffect(() => { if (known === undefined && isOpen) noteEditing(shownId); }, [known, shownId, isOpen]);

  // One element for the form from its first drawing on, so that it never starts again by itself.
  if (isOpen) {
    return <Editor key={turn} start={decision.start} unsaved={unsaved} onOpen={() => { if (!begun) setBegun(decision.start); }} />;
  }

  const title = known === undefined ? 'New cake' : 'Edit recipe';
  const back = known === undefined ? '/' : `/cakes/${known}`;
  if (decision.kind === 'wait') {
    // For a moment, in the shape of the form.
    return <Page title={title} cancel={back} pink edge wide={wide} actions={<Button disabled>Save</Button>} />;
  }
  if (decision.kind === 'offer') {
    const { draft, older } = decision;
    const discard = () => {
      const { cake } = draft;
      const gone = twins(draft, drafts!);
      setDrafts(drafts!.filter((other) => !gone.includes(other)));
      for (const other of gone) {
        // The version of a change that failed also waits in a message.
        if (other.source !== 'edit') void save.giveUp(other.cake);
        void dropUnfinished(account.id, other.cake, other.source);
      }
      forgetSearch(cake.id);
      if (known === undefined) setId(crypto.randomUUID());
      setDirect(null);
      toast({ text: 'Changes discarded', about: cake.id, undo: () => reopen(cake, { base: draft.base }) });
    };
    return (
      <Page title={title} back={back} pink edge wide={wide}>
        <Offer
          draft={draft} older={older} onContinue={() => begin(goOnWith(draft, situation))} onDiscard={discard}
          onAnother={known === undefined ? () => begin(emptyStart(crypto.randomUUID(), settings)) : undefined}
        />
      </Page>
    );
  }
  if (decision.kind === 'gone') {
    return (
      <Page title="This cake isn’t here any more." back="/" pink>
        <p><Link href="/" className={styles.link}>Cakes</Link></p>
      </Page>
    );
  }
  return (
    <Page title={title} back={back} pink edge wide={wide}>
      <Card large className={styles.offer}>
        <CakePicture cake={decision.cake ?? { name: '', type: 'cake' }} size={150} />
        <p>{known === undefined ? 'You can add a cake as soon as you’re online again.' : 'You can edit this recipe as soon as you’re online again.'}</p>
      </Card>
    </Page>
  );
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
