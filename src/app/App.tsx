import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import { supabase } from '../data/client';
import {
  StoreProvider, useAccount, useConnection, useProblems, useSaveState, useSignOut, useWho, useWorkspace,
  type Fallback, type Report, type Timing,
} from '../data/store';
import { Cake } from '../screens/Cake/Cake';
import { PricesProvider } from '../screens/Cake/prices';
import { Cakes } from '../screens/Cakes/Cakes';
import { EditCake } from '../screens/EditCake/EditCake';
import { showDraft } from '../screens/EditCake/opening';
import { dropLastLetters } from '../screens/EditCake/useDraft';
import { eur } from '../domain/format';
import { Button, IconButton } from '../ui/Button';
import { Nav } from '../ui/Nav';
import { Page } from '../ui/Page';
import { Sheet } from '../ui/Sheet';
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
      <PricesProvider><Shell /></PricesProvider>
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
        <Route path="/pantry"><Page title="Pantry" pink main /></Route>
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

/** A change that failed. It stays until she has dealt with it. */
function Problem({ report, more }: { report: Report; more: number }) {
  const { dismiss, insist } = useProblems();
  const { canSave } = useAccount();
  const [, navigate] = useLocation();
  const { id, text, draftOf, keepOpen, choice } = report;
  const close = () => void dismiss(id);
  return (
    <div role="alert" className={status.bar}>
      <div className={status.text}>
        <p>{text}{more > 0 && <span className={status.more}> And {more} more after this.</span>}</p>
        {keepOpen && <p>Keep Fofa open: this phone couldn’t keep your version.</p>}
      </div>
      {choice && (
        <div className={status.choice}>
          <Button kind="outline" onClick={close}>{choice.theirs}</Button>
          <Button disabled={!canSave} onClick={() => void insist(id)}>{choice.mine}</Button>
        </div>
      )}
      {draftOf && (
        <Button kind="outline" onClick={() => { close(); showDraft(draftOf); navigate(`/cakes/${draftOf}/edit`); }}>Look at it</Button>
      )}
      {!choice && <IconButton label="Close" icon={X} onClick={close} />}
    </div>
  );
}

/**
 * About changes that aren't saved, and the connection. One at a time, the most
 * urgent first; the next follows when it is closed or no longer true.
 */
function Notices({ connection }: { connection: 'offline' | 'unreachable' | null }) {
  const { reports } = useProblems();
  const { kind, kept, unreadable, tryNow } = useSaveState();
  const saving = useAfter(kind === 'saving', 400);
  const waiting = kind === 'waiting';
  const [unread, closeUnread] = useOnce(unreadable);

  let notice: ReactNode = null;
  if (!kept && (saving || waiting)) {
    // First of all: closing the app now would lose it.
    notice = (
      <div role="status" className={status.bar}>
        <p className={status.text}>{waiting ? 'Not saved yet.' : 'Saving…'} Keep Fofa open until it’s saved.</p>
        {waiting && <Button kind="outline" onClick={tryNow}>Try now</Button>}
      </div>
    );
  } else if (reports[0]) {
    notice = <Problem key={reports[0].id} report={reports[0]} more={reports.length - 1} />;
  } else if (waiting) {
    notice = (
      <div role="status" className={status.bar}>
        <p className={status.text}>Not saved yet. Fofa keeps trying.</p>
        <Button kind="outline" onClick={tryNow}>Try now</Button>
      </div>
    );
  } else if (connection === 'offline') {
    notice = <div role="status" className={status.bar}><p>You’re offline. You can look things up.</p></div>;
  } else if (connection === 'unreachable') {
    notice = <div role="alert" className={status.bar}><p>Can’t reach Fofa right now.</p><TryAgain /></div>;
  } else if (unread) {
    notice = (
      <div role="status" className={status.bar}>
        <p className={status.text}>Couldn’t read the changes kept on this phone.</p>
        <IconButton label="Close" icon={X} onClick={closeUnread} />
      </div>
    );
  } else if (saving) {
    notice = <div role="status" className={status.bar}><p>Saving…</p></div>;
  }
  return notice && (
    <>
      <div className={status.room} />
      <div className={status.notices}>{notice}</div>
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
