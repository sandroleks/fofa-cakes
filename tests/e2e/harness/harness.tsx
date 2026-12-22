// The real store, with a bare screen. The browser tests call the hooks through
// `window.fofa`, so saving can be tested before any screen uses it.
import { createRoot } from 'react-dom/client';
import { explain, StoreProvider, useAccount, useSave, useWho, useWorkspace } from '../../../src/data/store';

export interface Harness {
  workspace: ReturnType<typeof useWorkspace>;
  save: ReturnType<typeof useSave>;
  explain: typeof explain;
}

declare global {
  interface Window {
    fofa: Harness;
  }
}

function Screen() {
  const workspace = useWorkspace();
  const save = useSave();
  const { canSave } = useAccount();
  window.fofa = { workspace, save, explain };
  return (
    <>
      <p>{canSave ? 'Can save' : 'Read only'}</p>
      <ul>
        {workspace.cakes.map((cake) => (
          <li key={cake.id}>
            {cake.name}: {cake.myPrice ?? 'suggested'}{cake.onMenu ? ', on menu' : ''}, version {cake.version}
          </li>
        ))}
      </ul>
    </>
  );
}

function App() {
  const who = useWho();
  if (who.kind === 'loading' || who.kind === 'signed-out') return <p>{who.kind}</p>;
  return (
    <StoreProvider key={who.account.id} who={who} fallback={(view) => <p>{view}</p>}>
      <Screen />
    </StoreProvider>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
