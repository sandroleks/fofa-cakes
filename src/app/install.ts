// Putting Fofa on the home screen. Chrome offers that by itself too; this keeps its offer for the
// line in Settings. Listening begins with the app, because Chrome says it only once.
import { useSyncExternalStore } from 'react';

interface Offer extends Event { prompt(): Promise<unknown> }

let offer: Offer | null = null;
const listeners = new Set<() => void>();
function change(next: Offer | null) {
  offer = next;
  listeners.forEach((listener) => listener());
}

window.addEventListener('beforeinstallprompt', (event) => change(event as Offer));
window.addEventListener('appinstalled', () => change(null));

/** Asks the phone to install Fofa. Null when it is installed, or when this browser doesn't offer it now. */
export function useInstall(): (() => void) | null {
  const now = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => offer);
  if (!now) return null;
  return () => {
    // An offer can be used once. If she says no, Chrome makes a new one later.
    change(null);
    now.prompt().catch(() => {});
  };
}
