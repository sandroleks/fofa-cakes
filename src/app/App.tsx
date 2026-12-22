import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Route, Switch } from 'wouter';
import { supabase } from '../data/client';
import { isMember, loadWorkspace, type Workspace } from '../data/workspace';
import { costCake } from '../domain/cost';
import { eur } from '../domain/format';
import { Button } from '../ui/Button';
import { Nav } from '../ui/Nav';
import { Page } from '../ui/Page';
import styles from './App.module.css';
import { MoveData, useMoveData } from './MoveData';
import { hasSignInError, removeSignInError } from './signInError';

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [signInError] = useState(hasSignInError);

  useEffect(() => {
    if (signInError) removeSignInError();
  }, [signInError]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <Gate><p>Loading…</p></Gate>;
  if (session === null) return <SignIn returnedError={signInError} />;
  return <Account key={session.user.id} email={session.user.email ?? ''} />;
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

type State =
  | { kind: 'loading' | 'private' | 'unreachable' }
  | { kind: 'ready'; workspace: Workspace; refreshFailed: boolean };

function Account({ email }: { email: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [trying, setTrying] = useState(false);
  // Held here, so that a move carries on while she looks at another page.
  const moving = useMoveData();

  const load = useCallback(async () => {
    try {
      if (!(await isMember(supabase))) setState({ kind: 'private' });
      else setState({ kind: 'ready', workspace: await loadWorkspace(supabase), refreshFailed: false });
    } catch {
      // Keep what is already shown; only a screen with nothing loaded gives up.
      setState((previous) =>
        previous.kind === 'ready' ? { ...previous, refreshFailed: true } : { kind: 'unreachable' });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const tryAgain = async () => {
    setTrying(true);
    await load();
    setTrying(false);
  };
  const retry = (
    <Button kind="outline" busy={trying && 'Trying…'} onClick={tryAgain}>Try again</Button>
  );

  if (state.kind !== 'ready') {
    return (
      <Gate>
        {state.kind === 'loading' && <p>Loading…</p>}
        {state.kind === 'private' && <p role="alert" className={styles.problem}>This Fofa is private.</p>}
        {state.kind === 'unreachable' && (
          <div role="alert" className={styles.notice}>
            <p className={styles.problem}>Can’t reach Fofa right now.</p>
            {retry}
          </div>
        )}
        <Who email={email} />
      </Gate>
    );
  }

  return (
    <div className={styles.shell}>
      <Nav />
      <Switch>
        <Route path="/">
          <Page title="Cakes" pink main>
            <div className={styles.stack}>
              {state.refreshFailed && (
                <div role="alert" className={styles.notice}>
                  <p className={styles.problem}>Couldn’t refresh your cakes.</p>
                  {retry}
                </div>
              )}
              <CakeList workspace={state.workspace} />
              <MoveData workspace={state.workspace} onMoved={load} state={moving} />
            </div>
          </Page>
        </Route>
        <Route path="/pantry"><Page title="Pantry" pink main /></Route>
        <Route path="/menu"><Page title="Menu" pink main /></Route>
        <Route path="/settings">
          <Page title="Settings" back="/" pink>
            <div className={styles.stack}><Who email={email} /></div>
          </Page>
        </Route>
        <Route>
          <Page title="This page doesn’t exist." pink>
            <p><Link href="/" className={styles.link}>Cakes</Link></p>
          </Page>
        </Route>
      </Switch>
    </div>
  );
}

function Who({ email }: { email: string }) {
  return (
    <div className={styles.who}>
      <p>Signed in as {email}</p>
      <Button kind="outline" onClick={() => supabase.auth.signOut()}>Sign out</Button>
    </div>
  );
}

function CakeList({ workspace }: { workspace: Workspace }) {
  const ingredients = new Map(workspace.ingredients.map((item) => [item.id, item]));
  if (workspace.cakes.length === 0) return <p>No cakes in your account yet.</p>;
  return (
    <ul className={styles.cakes}>
      {workspace.cakes.map((cake) => {
        const cost = costCake(cake, (id) => ingredients.get(id), workspace.settings);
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
  );
}
