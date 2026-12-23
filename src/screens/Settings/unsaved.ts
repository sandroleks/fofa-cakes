// What she typed in Settings and hasn't saved. Undo brings it back after she left it, also from another
// screen. When the page itself went away, it is there again as soon as she opens Settings.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { dropSettingsForm, isStored, keepSettingsForm, readSettingsForms, type KeptSettings } from '../../data/settingsForms';
import { useAccount, useWorkspace } from '../../data/store';
import { navigate } from '../../ui/history';

/** Kept here until the form it belongs to takes it. */
const waiting = new Map<string, unknown>();
const listeners = new Set<() => void>();

export function bringBack(form: 'rate' | 'costs', typed: unknown) {
  waiting.set(form, typed);
  if (window.location.pathname === '/settings') listeners.forEach((listener) => listener());
  else navigate('/settings');
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** `take` gets what she wants back, once. */
export function useBroughtBack<T>(form: 'rate' | 'costs', take: (typed: T) => void) {
  const typed = useSyncExternalStore(subscribe, () => waiting.get(form) as T | undefined);
  const latest = useRef(take);
  useEffect(() => { latest.current = take; });
  useEffect(() => {
    if (typed === undefined) return;
    waiting.delete(form);
    latest.current(typed);
  }, [form, typed]);
}

/** What is in a form: `values` are the ones she changed. */
type Typed = Pick<KeptSettings, 'values' | 'from'>;

/** `take` gets what was in the form when the page went away, unless she has begun anew meanwhile. */
export function useFoundAgain(form: 'rate' | 'costs', take: (typed: Typed) => void): void {
  const { account } = useAccount();
  const { settings } = useWorkspace();
  const latest = useRef({ take, settings });
  useEffect(() => { latest.current = { take, settings }; });
  useEffect(() => {
    let left = false;
    void readSettingsForms(account.id).then((all) => {
      const kept = all.find((one) => one.form === form);
      if (!kept || left) return;
      if (isStored(kept, latest.current.settings)) void dropSettingsForm(account.id, form);
      else latest.current.take(kept);
    });
    return () => { left = true; };
  }, [account.id, form]);
}

/**
 * Keeps on the phone what isn't saved, with every digit. Null: there is nothing to keep any more. When
 * the form only disappears it stays kept; whoever gives it up calls the function that is returned.
 */
export function useKeeping(form: 'rate' | 'costs', typed: Typed | null): () => void {
  const { account } = useAccount();
  const { settings } = useWorkspace();
  const unsaved = typed && !isStored(typed, settings) ? typed : null;
  const kept = useRef(false);
  const drop = () => {
    if (kept.current) void dropSettingsForm(account.id, form);
    kept.current = false;
  };
  useEffect(() => {
    if (unsaved) {
      kept.current = true;
      keepSettingsForm(account.id, { form, values: unsaved.values, from: unsaved.from });
    } else drop();
  }, [account.id, form, unsaved]);
  return drop;
}
