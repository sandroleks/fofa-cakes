// What she typed in Settings and left unsaved. Undo brings it back, also from another screen.
import { useEffect, useRef, useSyncExternalStore } from 'react';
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
