// The screen for a new cake and for the recipe of one she has. It decides what the form opens
// with: the stored cake, or her unsaved version of it, which it offers first.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import type { Draft } from '../../data/drafts';
import { useAccount, useConnection, useSave, useWorkspace } from '../../data/store';
import { newCake } from '../../domain/recipe';
import type { Cake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Card } from '../../ui/Card';
import { Page } from '../../ui/Page';
import { useNewsRead, useToast } from '../../ui/Toast';
import styles from './EditCake.module.css';
import { isOlder, onStored } from './editing';
import { Editor } from './Editor';
import { editingId, isNewer, noteEditing, onOpening, reopen, takeOpening, type Opening } from './opening';
import { dropUnfinished, readUnfinished, twins, unfinishedOnly } from './useDraft';
import type { Start } from './useRecipe';

/** `id`: of a cake she has. Without it, a new one. */
export function EditCake({ id: known }: { id?: string }) {
  const { account, canSave } = useAccount();
  const { cakes, settings } = useWorkspace();
  const { notice } = useConnection();
  const save = useSave();
  const toast = useToast();
  const newsRead = useNewsRead();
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

  const findStored = (cakeId: string) => cakes.find((cake) => cake.id === cakeId);
  const baseOf = (cakeId: string): Cake => findStored(cakeId) ?? newCake(cakeId, settings);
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
        begin({ cake: opening.cake, base: opening.base ?? baseOf(opening.id), began: opening.base, source: 'edit', unsaved: true });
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

  /** What she is offered, or goes on with. */
  const open = unfinishedOnly(drafts ?? [], cakes, settings).filter(({ cake }) => (known === undefined
    // The one she was in before a reload may be stored by now.
    ? cake.id === editingId() || (cake.version === 0 && !findStored(cake.id))
    : cake.id === known));
  const takenBack = direct?.cake ? direct : null;
  const newer = takenBack && open.find(({ cake, source }) => source === 'edit' && isNewer(cake, takenBack));
  useEffect(() => { if (newer) stays(); }, [Boolean(newer)]);

  const start = begun ?? whatToOpen();
  const shownId = start?.cake.id ?? id;
  useLayoutEffect(() => { if (known === undefined && start) noteEditing(shownId); }, [known, shownId, Boolean(start)]);

  /** The form's beginning when there is nothing to ask her. */
  function whatToOpen(): Start | null {
    if (!drafts) return null;
    if (takenBack && !newer) {
      const { cake, base } = takenBack;
      return { cake, base: base ?? baseOf(cake.id), began: base, source: 'edit', unsaved: true };
    }
    const [offered] = offers();
    if (offered) return goesOn(offered) ? goOnWith(offered) : null;
    const stored = findStored(id);
    // She only starts with a connection. What she has begun she can always go on with.
    if ((known !== undefined && !stored) || (!canSave && notice !== null)) return null;
    return known === undefined ? empty(stored ? spare : id)
      : { cake: stored!, base: stored!, source: 'edit', unsaved: false };
  }
  function empty(cakeId: string): Start {
    const cake = newCake(cakeId, settings);
    return { cake, base: cake, source: 'edit', unsaved: false };
  }
  /** The one she was in before a reload comes first. */
  function offers(): Draft[] {
    return [...open.filter(({ cake }) => cake.id === id), ...open.filter(({ cake }) => cake.id !== id)];
  }
  /** Without asking: she chose this version already, or there is nothing else to open. */
  function goesOn(draft: Draft): boolean {
    const { cake } = draft;
    if (known !== undefined && !findStored(known) && cake.version === 0) return true;
    return direct !== null && !direct.cake && cake.id === direct.id && !(direct.asks && isBehind(draft));
  }
  /** On the cake as it is stored now, when only what this form doesn't show has changed. */
  function goOnWith({ cake, source, base }: Draft): Start {
    const stored = findStored(cake.id);
    // The saver names the draft of a change that failed after it.
    const failed = drafts!.some((draft) => draft.source === cake.after) ? cake.after : undefined;
    const onto = stored && onStored(cake, base, stored);
    if (!onto) return { cake, source, failed, base: stored ?? newCake(cake.id, settings), began: base, unsaved: true };
    return { cake: failed ? { ...onto, after: failed } : onto, source, failed, base: stored, began: stored, unsaved: true };
  }
  /** The recipe was changed after she began this version. */
  function isBehind(draft: Draft): boolean {
    const stored = findStored(draft.cake.id);
    return isOlder(draft, stored) && !(stored && onStored(draft.cake, draft.base, stored));
  }

  // One element for the form from its first drawing on, so that it never starts again by itself.
  if (start) {
    return <Editor key={turn} start={start} unsaved={unsaved} onOpen={() => { if (!begun) setBegun(start); }} />;
  }

  const title = known === undefined ? 'New cake' : 'Edit recipe';
  const back = known === undefined ? '/' : `/cakes/${known}`;
  // For a moment, in the shape of the form.
  if (!drafts) return <Page title={title} cancel={back} pink edge actions={<Button disabled>Save</Button>} />;

  const [offered] = offers();
  if (offered) {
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
      setDirect(null);
      toast({ text: 'Changes discarded', about: cake.id, undo: () => reopen(cake, { base: offered.base }) });
    };
    return (
      <Page title={title} back={back} pink edge>
        <Offer
          draft={offered} older={isBehind(offered)} onContinue={() => begin(goOnWith(offered))} onDiscard={discard}
          onAnother={known === undefined ? () => begin(empty(crypto.randomUUID())) : undefined}
        />
      </Page>
    );
  }

  const stored = known === undefined ? undefined : findStored(known);
  if (known !== undefined && !stored) {
    return (
      <Page title="This cake isn’t here any more." back="/" pink>
        <p><Link href="/" className={styles.link}>Cakes</Link></p>
      </Page>
    );
  }
  return (
    <Page title={title} back={back} pink edge>
      <Card large className={styles.offer}>
        <CakePicture cake={stored ?? { name: '', type: 'cake' }} size={150} />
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
