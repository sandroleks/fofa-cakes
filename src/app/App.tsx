import { useEffect, useState, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import { supabase } from '../data/client';
import {
  StoreProvider, useAccount, useConnection, useSignOut, useWho, useWorkspace, type Fallback,
} from '../data/store';
import { eur } from '../domain/format';
import { Button } from '../ui/Button';
import { Nav } from '../ui/Nav';
import { Page } from '../ui/Page';
import { Sheet } from '../ui/Sheet';
import styles from './App.module.css';
import { MoveData, useMoveData } from './MoveData';
import { hasSignInError, removeSignInError } from './signInError';
import status from './Status.module.css';

export function App() {
  const who = useWho();
  const [signInError] = useState(hasSignInError);

  useEffect(() => {
    if (signInError) removeSignInError();
  }, [signInError]);

  if (who.kind === 'loading') return <Gate><p>Loading…</p></Gate>;
  if (who.kind === 'signed-out') return <SignIn returnedError={signInError} />;
  return (
    <StoreProvider key={who.account.id} who={who} fallback={(view) => <NotYet view={view} />}>
      <Shell />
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
  const [location] = useLocation();
  const { notice, refresh } = useConnection();
  /** The list couldn't be read again after moving old data. */
  const [afterMove, setAfterMove] = useState(false);
  // Held here, so that a move carries on while she looks at another page.
  const moving = useMoveData();
  const moveNotice = afterMove && notice === 'unreachable';
  const bar = notice !== null && !(moveNotice && location === '/');

  return (
    <div className={styles.shell}>
      <Nav />
      <Switch>
        <Route path="/">
          <Page title="Cakes" pink main>
            <div className={styles.stack}>
              {moveNotice && (
                <div role="alert" className={styles.notice}>
                  <p className={styles.problem}>Couldn’t refresh your cakes.</p>
                  <TryAgain />
                </div>
              )}
              <Cakes moving={moving} onMoved={async () => setAfterMove(!(await refresh()))} />
            </div>
          </Page>
        </Route>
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
      {bar && (
        <>
          <div className={status.room} />
          {notice === 'offline' ? (
            <div role="status" className={status.bar}><p>You’re offline. You can look things up.</p></div>
          ) : (
            <div role="alert" className={status.bar}><p>Can’t reach Fofa right now.</p><TryAgain /></div>
          )}
        </>
      )}
    </div>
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
  const { unsaved, signOut } = useSignOut();
  const [losing, setLosing] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setLosing(null);
    setBusy(true);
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

function Cakes({ moving, onMoved }: { moving: ReturnType<typeof useMoveData>; onMoved: () => Promise<void> }) {
  const workspace = useWorkspace();
  const { canSave } = useAccount();
  return (
    <>
      {workspace.cakes.length === 0 ? <p>No cakes in your account yet.</p> : (
        <ul className={styles.cakes}>
          {workspace.cakes.map((cake) => {
            const cost = workspace.costOf(cake);
            return (
              <li key={cake.id} className={styles.cake}>
                <span className={styles.name}>
                  {cake.name}
                  {cost.problems.length > 0 && <span className={styles.incomplete}> (incomplete)</span>}
                </span>
                <span className={styles.price}>{eur(cost.price)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <fieldset disabled={!canSave} className={status.saving}>
        <MoveData workspace={workspace} onMoved={onMoved} state={moving} />
      </fieldset>
    </>
  );
}
