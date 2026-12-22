import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../data/client';
import { isMember, loadWorkspace, type Workspace } from '../data/workspace';
import { costCake } from '../domain/cost';
import { eur } from '../domain/format';
import { MoveData } from './MoveData';

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <main><p>Loading…</p></main>;
  if (session === null) return <SignIn />;
  return <Account key={session.user.id} email={session.user.email ?? ''} />;
}

function SignIn() {
  const [failed, setFailed] = useState(false);
  const signIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    setFailed(error !== null);
  };
  return (
    <main>
      <h1>Fofa</h1>
      <button type="button" onClick={signIn}>Sign in with Google</button>
      {failed && <p role="alert">Couldn’t open Google sign-in. Try again.</p>}
    </main>
  );
}

type State =
  | { kind: 'loading' | 'private' | 'unreachable' }
  | { kind: 'ready'; workspace: Workspace; refreshFailed: boolean };

function Account({ email }: { email: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [trying, setTrying] = useState(false);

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

  return (
    <main>
      <h1>Fofa</h1>
      {state.kind === 'loading' && <p>Loading…</p>}
      {state.kind === 'private' && <p role="alert">This Fofa is private.</p>}
      {state.kind === 'unreachable' && (
        <p role="alert">Can’t reach Fofa right now. <TryAgain trying={trying} onClick={tryAgain} /></p>
      )}
      {state.kind === 'ready' && (
        <>
          {state.refreshFailed && (
            <p role="alert">Couldn’t refresh your cakes. <TryAgain trying={trying} onClick={tryAgain} /></p>
          )}
          <CakeList workspace={state.workspace} />
          <MoveData workspace={state.workspace} onMoved={load} />
        </>
      )}
      <p>Signed in as {email}</p>
      <button type="button" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </main>
  );
}

function TryAgain({ trying, onClick }: { trying: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={trying} onClick={onClick}>
      {trying ? 'Trying…' : 'Try again'}
    </button>
  );
}

function CakeList({ workspace }: { workspace: Workspace }) {
  const ingredients = new Map(workspace.ingredients.map((item) => [item.id, item]));
  if (workspace.cakes.length === 0) return <p>No cakes in your account yet.</p>;
  return (
    <>
      <h2>Cakes</h2>
      <ul>
        {workspace.cakes.map((cake) => {
          const cost = costCake(cake, (id) => ingredients.get(id), workspace.settings);
          return (
            <li key={cake.id}>
              {cake.name}: {eur(cost.price)}{cost.problems.length > 0 && ' (incomplete)'}
            </li>
          );
        })}
      </ul>
    </>
  );
}
