import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import { supabase } from '../data/client';
import { draftsFor } from '../data/drafts';
import {
  StoreProvider, useAccount, useConnection, useProblems, useSave, useSaveState, useSignOut, useWho, useWorkspace,
  type Fallback, type Report, type Timing,
} from '../data/store';
import { Cake } from '../screens/Cake/Cake';
import { PriceQuestions } from '../screens/Cake/PriceQuestions';
import { PricesProvider, usePrices } from '../screens/Cake/prices';
import { Cakes } from '../screens/Cakes/Cakes';
import { Pantry } from '../screens/Pantry/Pantry';
import { EditCake } from '../screens/EditCake/EditCake';
import { showDraft } from '../screens/EditCake/opening';
import { dropLastLetters } from '../screens/EditCake/useDraft';
import { eur } from '../domain/format';
import { sameCake } from '../domain/recipe';
import type { ShownCake } from '../domain/types';
import { Button, IconButton } from '../ui/Button';
import { Nav } from '../ui/Nav';
import { Page } from '../ui/Page';
import { Sheet } from '../ui/Sheet';
import { TopLine, useTopLinePlace } from '../ui/TopLine';
import styles from './App.module.css';
import { useMoveData } from './MoveData';
import { noteReturn, takeReturn } from './returning';
import { hasSignInError, removeSignInError } from './signInError';
import status from './Status.module.css';

/** `probe` and `timing` are for the browser tests' page. */
export function App({ probe, timing }: { probe?: ReactNode; timing?: Timing }) {
  const who = useWho();
  const [signInError] = useState(hasSignInError);

  useEffect(() => {
    if (signInError) removeSignInError();
  }, [signInError]);

  if (who.kind === 'loading') return <Gate><p>Loading…</p></Gate>;
  if (who.kind === 'signed-out') return <SignIn returnedError={signInError} />;
  return (
    <StoreProvider who={who} timing={timing} fallback={(view) => <NotYet view={view} />}>
      <PricesProvider>
        <Shell />
        <PriceQuestions />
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

function SignIn({ returnedError }: { returnedError: boolean }) {
  const [problem, setProblem] = useState(returnedError ? 'Couldn’t sign you in. Try again.' : '');
  // Before Google takes her away. Afterwards the app goes on from there.
  useEffect(noteReturn, []);
  const signIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    setProblem(error ? 'Couldn’t open Google sign-in. Try again.' : '');
  };
  return (
    <Gate>
      <Button full onClick={signIn}>Sign in with Google</Button>
      {problem && <p role="alert" className={styles.problem}>{problem}</p>}
    </Gate>
  );
}

/** Signed in, with nothing of hers to show. */
function NotYet({ view }: { view: Fallback }) {
  return (
    <Gate>
      {view === 'loading' && <p>Loading…</p>}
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
  const { notice, refresh } = useConnection();
  /** The list couldn't be read again after moving old data. */
  const [afterMove, setAfterMove] = useState(false);
  // Held here, so that a move carries on while she looks at another page.
  const moving = useMoveData();
  const moveNotice = afterMove && notice === 'unreachable';
  const bar = notice !== null && !(moveNotice && location === '/');
  // Where her sign-in ended.
  useLayoutEffect(() => {
    const path = takeReturn();
    if (path && window.location.pathname === '/') navigate(path);
  }, [navigate]);

  return (
    <div className={styles.shell}>
      {/* Inside a cake, phones show that screen's own buttons there instead. */}
      <div className={location.startsWith('/cakes/') ? styles.inside : undefined}><Nav /></div>
      <Switch>
        <Route path="/">
          <Cakes
            notice={moveNotice && (
              <div role="alert" className={styles.notice}>
                <p className={styles.problem}>Couldn’t refresh your cakes.</p>
                <TryAgain />
              </div>
            )}
            moving={moving}
            onMoved={async () => setAfterMove(!(await refresh()))}
          />
        </Route>
        <Route path="/cakes/new"><EditCake key="new" /></Route>
        <Route path="/cakes/:id/edit">{({ id }) => <EditCake key={id} id={id!} />}</Route>
        <Route path="/cakes/:id">{({ id }) => <Cake id={id!} />}</Route>
        <Route path="/pantry"><Pantry /></Route>
        <Route path="/menu"><Page title="Menu" pink main /></Route>
        <Route path="/settings">
          <Page title="Settings" back="/" pink>
            <div className={styles.stack}><Who /></div>
          </Page>
        </Route>
        <Route>
          <Page title="This page doesn’t exist." pink>
            <p><Link href="/" className={styles.link}>Cakes</Link></p>
          </Page>
        </Route>
      </Switch>
      <Notices connection={bar ? notice : null} />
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

  if (!found || found.id !== id) return null;
  const { mine } = found;
  const stored = cakes.find((cake) => cake.id === mine.id);
  // Only the price is hers: then that is all there is to say, and to try again.
  if (stored && stored.myPrice !== mine.myPrice && sameCake({ ...mine, myPrice: stored.myPrice }, stored)
    && costOf(stored).problems.length === 0) {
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
