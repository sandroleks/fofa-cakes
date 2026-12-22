// The ingredient form that was open when the app went away, for the screen it belongs to.
// data/forms.ts keeps it; the form itself puts every letter there.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { forgetDamaged, readForms, type KeptForm } from '../../data/forms';
import { useAccount } from '../../data/store';
import type { Ingredient } from '../../domain/types';
import { useToast } from '../../ui/Toast';
import { readUnfinished } from '../EditCake/useDraft';

const lockOf = (accountId: string, id: string) => `fofa-form/${accountId}/${id}`;

/** While a form is open here, no other tab offers it. Returns the function that ends this. */
export function holdForm(accountId: string, id: string): () => void {
  const asking = new AbortController();
  let release = () => {};
  const closed = new Promise<void>((done) => { release = done; });
  navigator.locks?.request(lockOf(accountId, id), { signal: asking.signal }, () => closed).catch(() => {});
  return () => {
    asking.abort();
    release();
  };
}

async function isOpenElsewhere(accountId: string, id: string): Promise<boolean> {
  const isHeld = async () => (await navigator.locks?.query())?.held?.some(({ name }) => name === lockOf(accountId, id)) ?? false;
  if (!(await isHeld())) return false;
  // After a reload the old page may still be on its way out.
  await new Promise((done) => { setTimeout(done, 300); });
  return isHeld();
}

/** What was offered since the app was opened. A reload is no new start, unless she has typed since. */
const OFFERED = 'fofa-forms-offered';
function offered(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(OFFERED) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}
function noteOffered({ id, at }: KeptForm) {
  try {
    sessionStorage.setItem(OFFERED, JSON.stringify({ ...offered(), [id]: at }));
  } catch {
    // Then it is offered once more.
  }
}

/**
 * Once, when a screen appears: shows the form she had open there. `recipe`: the cake she edits;
 * without one, this is the pantry. `open` shows an IngredientForm with this `start`: it finds what
 * she typed by the id. It returns false when another form is open already.
 */
export function useReopened(recipe: string | undefined, open: (start: Partial<Ingredient>, form: KeptForm) => boolean | void): void {
  const { account } = useAccount();
  const toast = useToast();
  const show = useRef(open);
  useLayoutEffect(() => { show.current = open; });
  useEffect(() => {
    let gone = false;
    const look = async () => {
      const [{ found, damaged }, drafts] = await Promise.all([
        readForms(account.id), recipe === undefined ? readUnfinished(account.id) : [],
      ]);
      if (gone) return;
      if (damaged > 0 && recipe === undefined) {
        toast({ text: 'Couldn’t read an ingredient you were entering.', tone: 'problem' });
        forgetDamaged(account.id);
      }
      const before = offered();
      const [form] = found.filter((one) => before[one.id] !== one.at && (recipe === undefined
        // One that belongs to an unfinished recipe waits there.
        ? !drafts.some(({ cake }) => cake.id === one.recipe) : one.recipe === recipe));
      if (!form || await isOpenElsewhere(account.id, form.id) || gone) return;
      if (show.current({ id: form.id }, form) !== false) noteOffered(form);
    };
    void look();
    return () => { gone = true; };
  }, []);
}
