// The app as it is, with a probe inside: the browser tests call the hooks
// through `window.fofa`, so saving is tested before any screen uses it.
// `?limit=` and `?every=` shorten the time limit and the pause between tries;
// `?cake=` shows a price field and a switch for that cake; with `?takes` that
// screen deals with its problems itself, and with `?price` it is the one in Prices.tsx.
// `?ingredient` shows buttons that open the ingredient form.
import '@fontsource/dm-serif-display/400.css';
import '@fontsource-variable/figtree/wght.css';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Router } from 'wouter';
import '../../../src/ui/tokens.css';
import '../../../src/ui/base.css';
import { App } from '../../../src/app/App';
import { useAccount, useSave, useWorkspace, type SaveProblem } from '../../../src/data/store';
import type { ShownCake } from '../../../src/domain/types';
import { useAppLocation } from '../../../src/ui/history';
import { NumberField } from '../../../src/ui/NumberField';
import { ToastProvider } from '../../../src/ui/Toast';
import { IngredientForms } from './Ingredients';
import { PriceField, PriceQuestions } from './Prices';

export interface Harness {
  workspace: ReturnType<typeof useWorkspace>;
  save: ReturnType<typeof useSave>;
}

declare global {
  interface Window {
    fofa: Harness;
  }
}

function Probe() {
  const workspace = useWorkspace();
  const save = useSave();
  const { canSave } = useAccount();
  const [left, setLeft] = useState(false);
  window.fofa = { workspace, save };
  const chosen = workspace.cakes.find((cake) => cake.name === asked.get('cake'));
  return (
    <section aria-label="Probe">
      <p>{canSave ? 'Can save' : 'Read only'}</p>
      <ul>
        {workspace.cakes.map((cake) => (
          <li key={cake.id} data-probe="cake">
            {cake.name}: {cake.myPrice ?? 'suggested'}, “{cake.description}”, version {cake.version}
          </li>
        ))}
      </ul>
      {chosen && !left && (asked.has('price') ? <PriceField cake={chosen} /> : <PriceAndSwitch cake={chosen} />)}
      {asked.has('price') && <PriceQuestions />}
      {asked.has('ingredient') && <IngredientForms />}
      <button type="button" onClick={() => setLeft(true)}>Leave this cake</button>
    </section>
  );
}

/** Used as a cake page would: the price is saved on leaving the field, the switch at once. */
function PriceAndSwitch({ cake }: { cake: ShownCake }) {
  const save = useSave();
  const [price, setPrice] = useState(cake.myPrice);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const onProblem = asked.has('takes') ? setProblem : undefined;
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <NumberField
        label="My price" value={price} onChange={setPrice}
        onBlur={() => { if (price !== cake.myPrice) void save.cake({ ...cake, myPrice: price }, { onProblem }); }}
      />
      <button type="button" role="switch" aria-checked={cake.onMenu} style={{ height: 52 }}
        onClick={() => void save.cake({ ...cake, onMenu: !cake.onMenu })}
      >
        On the menu
      </button>
      {problem && <p>The screen heard: {problem.kind}</p>}
    </form>
  );
}

// Read once: the app changes the address as she moves around.
const asked = new URLSearchParams(location.search);
const number = (name: string) => Number(asked.get(name)) || undefined;
const timing = { limit: number('limit'), every: number('every') };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router hook={useAppLocation}>
      <ToastProvider>
        <App probe={<Probe />} timing={timing} />
      </ToastProvider>
    </Router>
  </StrictMode>,
);
