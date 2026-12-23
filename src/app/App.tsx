import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import { draftsFor } from '../data/drafts';
import {
  StoreProvider, useAccount, useConnection, useProblems, useSave, useSaveState, useSignOut, useWho, useWorkspace,
  type Fallback, type Report, type Timing,
} from '../data/store';
import { PriceQuestions } from '../screens/Cake/PriceQuestions';
import { PricesProvider, usePrices } from '../screens/Cake/prices';
import { SignIn } from '../screens/SignIn/SignIn';
import { showDraft } from '../screens/EditCake/opening';
import { dropLastLetters, readUnfinished } from '../screens/EditCake/useDraft';
import { forgetRestore } from '../screens/Settings/restoring';
import { eur } from '../domain/format';
import type { ShownCake } from '../domain/types';
import { Button, IconButton } from '../ui/Button';
import { Nav } from '../ui/Nav';
import { Page } from '../ui/Page';
import { Sheet } from '../ui/Sheet';
import { useUndoOffered } from '../ui/Toast';
import { TopLine, useTopLinePlace } from '../ui/TopLine';
import { useInField } from '../ui/typing';
import { isCakePage, useWide } from '../ui/wide';
import styles from './App.module.css';
import { haveFonts, keepCopy, returnToPlace, setBusy, started, update, useNewVersion } from './newVersion';
import { ListAndCake } from './ListAndCake';
import { useOldest } from './oldest';
import { Deleted, EditCake, loadTheRest, Menu, Pantry, RestoreAgain, Settings } from './parts';
import { Placeholder } from './Placeholder';
import { takeReturn } from './returning';
import { hasSignInError, removeSignInError } from './signInError';
import status from './Status.module.css';

/** `probe` and `timing` are for the browser tests' page. */
export function App({ probe, timing }: { probe?: ReactNode; timing?: Timing }) {
  const asked = useWho();
  const { asking, late, tooOld, again } = useOldest();
  // As long as it isn't known whether this version may save: her cakes from this phone, and nothing sent.
  const who = useMemo(() => (asking && asked.kind === 'signed-in'
    ? { ...asked, kind: 'checking' as const, late, recheck: async () => again() } : asked), [asking, late, asked, again]);
  const [signInError] = useState(hasSignInError);

  useEffect(() => {
    if (signInError) removeSignInError();
  }, [signInError]);

  if (tooOld) return <TooOld />;
  if (who.kind === 'loading') return <Placeholder known={false} />;
  if (who.kind === 'signed-out') return <Welcome returnedError={signInError} />;
  return (
    <StoreProvider who={who} timing={timing} fallback={(view) => <NotYet view={view} />}>
      <PricesProvider>
        <Shell />
        <PriceQuestions />
        <RestoreAgain />
      </PricesProvider>
      {probe}
    </StoreProvider>
  );
}

/** What shows before her cakes can: no navigation. */
function Gate({ children }: { children: ReactNode }) {
  return (
    <Page title="Fofa" pink>
      <div className={styles.stack}>{children}</div>
    </Page>
  );
}

/** The database has changed since this version. What she typed stays on this phone, and is sent by the next one. */
function TooOld() {
  const [updating, setUpdating] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(started, []);
  const goOn = async () => {
    setUpdating(true);
    setFailed(false);
    if (window.startFresh) await window.startFresh();
    else window.location.reload();
    setUpdating(false);
    setFailed(true);
  };
  return (
    <Gate>
      <div role="alert" className={styles.notice}>
        <p>This Fofa is too old. Update to go on.</p>
        {failed && <p className={styles.problem}>Couldn’t update. Check your connection and try again.</p>}
      </div>
      <Button full busy={updating && 'Updating…'} onClick={goOn}>Update</Button>
    </Gate>
  );
}

/** The sign-in page. On a first visit the rest of Fofa comes while she is at Google. */
function Welcome({ returnedError }: { returnedError: boolean }) {
  useEffect(afterStart, []);
  return <SignIn returnedError={returnedError} />;
}

/** What the first screen didn't need: the other screens, and then the copy for starting without a connection. */
function afterStart() {
  started();
  void loadTheRest().then(keepCopy).then(haveFonts);
}

/** Signed in, with nothing of hers to show. */
function NotYet({ view }: { view: Fallback }) {
  // That there is nothing to show is also a start.
  useEffect(() => { if (view !== 'loading') started(); }, [view]);
  // Beside her cakes: the list waits for it, and would be empty for a moment after the placeholder.
  const { account } = useAccount();
  useEffect(() => void readUnfinished(account.id), [account.id]);
  if (view === 'loading') return <Placeholder known />;
  return (
    <Gate>
      {view === 'private' && <p role="alert" className={styles.problem}>This Fofa is private.</p>}
      {view === 'unreachable' && (
        <div role="alert" className={styles.notice}>
          <p className={styles.problem}>Can’t reach Fofa right now.</p>
          <TryAgain />
        </div>
      )}
      <Who />
    </Gate>
  );
}

function TryAgain() {
  const { retry } = useConnection();
  const [trying, setTrying] = useState(false);
  const tryAgain = async () => {
    setTrying(true);
    await retry();
    setTrying(false);
  };
  return <Button kind="outline" busy={trying && 'Trying…'} onClick={tryAgain}>Try again</Button>;
}

function Shell() {
  const [location, navigate] = useLocation();
  const { notice } = useConnection();
  // Where her sign-in ended.
  useLayoutEffect(() => {
    const path = takeReturn();
    if (path && window.location.pathname === '/') navigate(path);
  }, [navigate]);
  useEffect(() => {
    returnToPlace();
    afterStart();
  }, []);

  return (
    <div className={styles.shell}>
      {/* Inside a cake, phones show that screen's own buttons there instead. */}
      <div className={location.startsWith('/cakes/') ? styles.inside : undefined}><Nav /></div>
      <Switch>
        <Route path="/cakes/new"><EditCake key="new" /></Route>
        <Route path="/cakes/:id/edit">{({ id }) => <EditCake key={id} id={id!} />}</Route>
        {/* One route for both, so that the list stays when a cake opens beside it. */}
        <Route path={/^\/(?:cakes\/(?<id>[^/]+)\/?)?$/}>{({ id }) => <ListAndCake id={id} />}</Route>
        <Route path="/pantry"><Pantry /></Route>
        <Route path="/menu"><Menu /></Route>
        <Route path="/settings"><Settings><Who /></Settings></Route>
        <Route path="/settings/deleted"><Deleted /></Route>
        <Route>
          <Page title="This page doesn’t exist." pink>
            <p><Link href="/" className={styles.link}>Cakes</Link></p>
          </Page>
        </Route>
      </Switch>
      <Notices connection={notice} />
    </div>
  );
}

/** True once `on` has lasted this long. */
function useAfter(on: boolean, delay: number): boolean {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setPassed(true), delay);
    return () => {
      clearTimeout(timer);
      setPassed(false);
    };
  }, [on, delay]);
  return on && passed;
}

/** Whether to say something that is `on`: only the first time in a visit, and until she closes it. */
function useOnce(on: boolean): [show: boolean, close: () => void] {
  const [was, setWas] = useState(on);
  const [done, setDone] = useState(false);
  if (was !== on) {
    setWas(on);
    if (was) setDone(true);
  }
  return [on && !done, () => setDone(true)];
}

/**
 * Only for the last release at an address that Fofa leaves: an installed app keeps starting from its
 * copy, so sending the address on isn't enough. It comes after everything about unsaved changes.
 */
const MOVED_TO: string | undefined = import.meta.env.VITE_MOVED_TO;

/** The screens that only show: whatever she types has a screen or a panel of its own. */
const LISTS = ['/', '/pantry', '/menu'];

/** What the app has to say, for the bottom of a list or for the top bar. */
interface Notice {
  /** A few words, for the bar. */
  line: string;
  /** The panel she opens with the line: its title, and the text when it says more than at the bottom of a list. */
  title: string;
  more?: ReactNode;
  /** Something is wrong, or closing the app now would lose something. */
  urgent?: boolean;
  text: ReactNode;
  /** In a panel, `done` closes it. At the bottom of a list there is none. */
  buttons?: (done?: () => void) => ReactNode;
  /** Where the panel says more, it can also offer more. */
  panelButtons?: ((done: () => void) => ReactNode) | null;
}

/**
 * What exactly wasn't saved, from her version as it is kept on this phone. Null while that is
 * looked up, and for everything but a cake.
 */
function useFailure(report: Report | undefined): {
  text: string;
  price?: { again(): void; leave(): void };
} | null {
  const { account } = useAccount();
  const { cakes, costOf } = useWorkspace();
  const { change } = usePrices();
  const save = useSave();
  const [found, setFound] = useState<{ id: string; mine: ShownCake } | null>(null);
  const id = report?.id;
  const cakeId = report?.draftOf;
  useEffect(() => {
    if (!id || !cakeId) return;
    let left = false;
    void draftsFor(account.id, cakeId).then((drafts) => {
      const draft = drafts.find(({ source }) => source === id);
      if (draft && !left) setFound({ id, mine: draft.cake });
    });
    return () => { left = true; };
  }, [account.id, id, cakeId]);

  if (!report || !found || found.id !== id) return null;
  const { mine } = found;
  const stored = cakes.find((cake) => cake.id === mine.id);
  // The price goes on the cake as it is now, whatever another device changed about it since.
  if (report.what === 'price' && stored && costOf(stored).problems.length === 0) {
    const hers = costOf({ ...stored, myPrice: mine.myPrice }).price;
    return {
      text: `Your price of ${eur(hers)} wasn’t saved. It’s still ${eur(costOf(stored).price)}.`,
      price: {
        again: () => {
          change(stored, mine.myPrice);
          void save.giveUp(mine);
        },
        leave: () => void save.giveUp(mine),
      },
    };
  }
  const name = (stored?.name ?? mine.name).trim() || 'a new cake';
  return { text: `Your changes to ${name} weren’t saved. They’re kept on this phone.` };
}

/**
 * About changes that aren't saved, and the connection. One at a time, the most
 * urgent first; the next follows when it is closed or no longer true.
 */
function useNotice(connection: 'offline' | 'unreachable' | null): Notice | null {
  const { reports, dismiss, insist } = useProblems();
  const { kind, names, kept, unreadable, tryNow } = useSaveState();
  const [location, navigate] = useLocation();
  const saving = useAfter(kind === 'saving', 400);
  const waiting = kind === 'waiting';
  const [unread, closeUnread] = useOnce(unreadable);
  const [report] = reports;
  const failure = useFailure(report);
  const inEditor = /^\/cakes\/(new|[^/]+\/edit)$/.test(location);
  // Only where nothing is open, nothing is being typed, and nothing can still be undone.
  const [inField, undoOffered] = [useInField(), useUndoOffered()];
  // On a wide screen a list also stands beside the open cake.
  const wide = useWide();
  const showsList = LISTS.includes(location) || (wide && isCakePage(location));
  const calm = showsList && !inField && !undoOffered;
  // Settings has more that a reload would interrupt: a file she chooses, a copy on its way to another app.
  const busy = undoOffered || kind !== 'idle' || inEditor || location.startsWith('/settings');
  useEffect(() => setBusy(busy), [busy]);
  useEffect(() => () => setBusy(false), []);
  const [newVersion, closeNewVersion] = useOnce(useNewVersion());
  const [updating, setUpdating] = useState(false);
  useEffect(() => {
    if (!updating) return;
    // What she has just changed goes first. If that takes longer, she is asked again.
    if (calm && kind === 'idle') update();
    else if (!calm || waiting) setUpdating(false);
  }, [updating, calm, kind, waiting]);

  const tryButton = (done?: () => void) => <Button kind="outline" onClick={() => { tryNow(); done?.(); }}>Try now</Button>;
  /** The panel has a Close of its own, which only closes the panel. */
  const closeButton = (close: () => void, done?: () => void) => (done
    ? <Button kind="outline" onClick={() => { close(); done(); }}>Got it</Button>
    : <IconButton label="Close" icon={X} onClick={close} />);
  if (!kept && (saving || waiting)) {
    // First of all: closing the app now would lose it.
    return {
      line: 'Keep Fofa open until it’s saved', title: 'Keep Fofa open', urgent: true,
      text: <p>{waiting ? 'Not saved yet.' : 'Saving…'} Keep Fofa open until it’s saved.</p>,
      more: <p>This phone couldn’t keep your change to {listed.format(names)}. If you close Fofa now, it’s lost.</p>,
      buttons: waiting ? tryButton : undefined,
    };
  }
  if (report) {
    // It stays until she has dealt with it.
    const { id, draftOf, keepOpen, choice } = report;
    const others = reports.length - 1;
    const close = () => void dismiss(id);
    const andMore = others > 0 && <span className={status.more}> And {others} more after this.</span>;
    const lookAt = (done?: () => void) => {
      close();
      done?.();
      showDraft(draftOf!);
      navigate(`/cakes/${draftOf}/edit`);
    };
    return {
      line: 'Not saved. See why', title: 'Not saved', urgent: true,
      more: failure && <p>{failure.text}{andMore}</p>,
      panelButtons: failure && ((done) => failure.price
        ? (
          <>
            <Button onClick={() => { done(); failure.price!.again(); }}>Try again</Button>
            <Button kind="outline" onClick={() => { done(); failure.price!.leave(); }}>Leave it</Button>
          </>
        )
        : <Button onClick={() => lookAt(done)}>Look at it</Button>),
      text: (
        <>
          <p>{report.text}{andMore}</p>
          {keepOpen && <p>Keep Fofa open: this phone couldn’t keep your version.</p>}
        </>
      ),
      buttons: (done) => (
        <>
          {choice && (
            <div className={status.choice}>
              <Button kind="outline" onClick={() => { close(); done?.(); }}>{choice.theirs}</Button>
              <Button onClick={() => { void insist(id); done?.(); }}>{choice.mine}</Button>
            </div>
          )}
          {draftOf && (
            <Button kind="outline" onClick={() => lookAt(done)}>Look at it</Button>
          )}
          {!choice && closeButton(close, done)}
        </>
      ),
    };
  }
  if (waiting) {
    return {
      line: 'Not saved yet', title: 'Not saved yet',
      text: <p>Not saved yet. Fofa keeps trying.</p>,
      more: <p>Your change to {listed.format(names)} is kept on this phone. Fofa keeps trying.</p>,
      buttons: tryButton,
    };
  }
  if (connection === 'offline') {
    return {
      line: 'You’re offline', title: 'You’re offline',
      text: <p>You’re offline. You can look things up.</p>,
      more: (
        <p>
          {inEditor
            ? 'Keep typing. It’s kept on this phone. Save when you’re back online.'
            : 'You can look things up. What you have begun is saved when you’re back online.'}
        </p>
      ),
    };
  }
  if (connection === 'unreachable') {
    return {
      line: 'Can’t reach Fofa', title: 'Can’t reach Fofa', urgent: true,
      text: <p>Can’t reach Fofa right now.</p>,
      more: <p>You see what this phone has kept. Fofa tries again by itself.</p>,
      buttons: () => <TryAgain />,
    };
  }
  if (unread) {
    return {
      line: 'Some changes can’t be read', title: 'Some changes can’t be read',
      text: <p>Couldn’t read the changes kept on this phone.</p>,
      buttons: (done) => closeButton(closeUnread, done),
    };
  }
  if (saving) return { line: 'Saving…', title: 'Saving…', text: <p>Saving…</p>, more: <p>Your change to {listed.format(names)} is on its way.</p> };
  if (MOVED_TO && calm) {
    return {
      line: 'Fofa has moved', title: 'Fofa has moved',
      text: <p>Fofa has moved. Go on at its new address.</p>,
      buttons: () => <Button kind="outline" onClick={() => window.location.assign(MOVED_TO)}>Open</Button>,
    };
  }
  if (newVersion && calm) {
    return {
      line: 'A new version is ready', title: 'A new version is ready',
      text: <p>A new version of Fofa is ready.</p>,
      buttons: (done) => (
        <div className={status.pair}>
          <Button kind="outline" busy={updating && 'Updating…'} onClick={() => setUpdating(true)}>Update</Button>
          {closeButton(closeNewVersion, done)}
        </div>
      ),
    };
  }
  return null;
}

/** At the bottom of a list. On a page whose content may not be covered: a line in its bar, and more on a tap. */
function Notices({ connection }: { connection: 'offline' | 'unreachable' | null }) {
  const notice = useNotice(connection);
  const place = useTopLinePlace();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // Settled while she read it. The next one doesn't open by itself.
  if (open && (!notice || !place)) setOpen(false);
  if (!notice) return null;
  if (place) {
    return (
      <>
        <TopLine place={place} text={notice.line} urgent={notice.urgent} onClick={() => setOpen(true)} />
        <Sheet title={notice.title} open={open} onClose={close}>
          <div className={status.panel}>
            {notice.more ?? notice.text}
            {notice.panelButtons ? notice.panelButtons(close) : notice.buttons?.(close)}
          </div>
        </Sheet>
      </>
    );
  }
  return (
    <>
      <div className={status.room} />
      <div className={status.notices}>
        <div role={notice.urgent ? 'alert' : 'status'} className={status.bar}>
          <div className={status.text}>{notice.text}</div>
          {notice.buttons?.()}
        </div>
      </div>
    </>
  );
}

function Who() {
  const { account } = useAccount();
  return (
    <div className={styles.who}>
      <p>Signed in as {account.email}</p>
      <SignOut />
    </div>
  );
}

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });

function SignOut() {
  const { account } = useAccount();
  const { unsaved, signOut } = useSignOut();
  const [losing, setLosing] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setLosing(null);
    setBusy(true);
    dropLastLetters(account.id);
    await forgetRestore(account.id);
    await signOut();
  };
  const ask = async () => {
    const names = await unsaved();
    if (names.length === 0) await leave();
    else setLosing(names);
  };
  return (
    <>
      <Button kind="outline" busy={busy && 'Signing out…'} onClick={ask}>Sign out</Button>
      <Sheet title="Unsaved changes" open={losing !== null} onClose={() => setLosing(null)}>
        <p>You have unsaved changes to {listed.format(losing ?? [])}. Sign out and lose them?</p>
        <div className={styles.stack}>
          <Button kind="danger" full onClick={leave}>Sign out</Button>
          <Button kind="outline" full onClick={() => setLosing(null)}>Stay</Button>
        </div>
      </Sheet>
    </>
  );
}
