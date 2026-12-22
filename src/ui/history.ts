// The app's use of the browser's history, so that Android's back button always
// goes to the previous screen, and closes an open sheet first.
import { useCallback } from 'react';
import { useLocation } from 'wouter';
import { useBrowserLocation } from 'wouter/use-browser-location';

interface Entry {
  /** There is an earlier screen of this app to go back to. */
  inApp?: boolean;
  /** This entry only holds an open sheet. Its address is the screen under it. */
  sheet?: string;
}

const entry = (): Entry => (history.state as Entry | null) ?? {};

/** wouter's browser location, marking entries and never leaving a sheet's entry behind. */
export function useAppLocation(...args: Parameters<typeof useBrowserLocation>) {
  const [location, navigate] = useBrowserLocation(...args);
  const go = useCallback((to: string | URL, options?: { replace?: boolean; state?: unknown }) => {
    const { sheet, ...current } = entry();
    // From a sheet, the new screen takes the sheet's place.
    const replace = Boolean(options?.replace) || sheet !== undefined;
    const newScreen = sheet !== undefined || !replace;
    navigate(to, { replace, state: newScreen ? { inApp: true } : current });
    if (newScreen) window.scrollTo(0, 0);
  }, [navigate]);
  return [location, go] as [string, typeof go];
}

/** Goes to the previous screen. A screen opened directly goes to `fallback` instead. */
export function useBack(fallback: string): () => void {
  const [, navigate] = useLocation();
  return useCallback(() => {
    if (entry().inApp) history.back();
    else navigate(fallback, { replace: true });
  }, [fallback, navigate]);
}

const releasing = new Map<string, number>();

/**
 * Gives an open sheet its own history entry and calls `onBack` when she goes back
 * past it. Returns the function that gives the entry up again.
 */
export function holdEntry(id: string, onBack: () => void): () => void {
  const current = entry();
  if (current.sheet === id) {
    // Opened again at once (React does this in development): keep the entry.
    window.clearTimeout(releasing.get(id));
    releasing.delete(id);
  } else if (current.sheet !== undefined && releasing.has(current.sheet)) {
    // One sheet replacing another.
    history.replaceState({ ...current, sheet: id }, '');
  } else {
    history.pushState({ ...current, sheet: id }, '');
  }

  const popped = () => {
    if (entry().sheet !== id) onBack();
  };
  window.addEventListener('popstate', popped);

  return () => {
    window.removeEventListener('popstate', popped);
    // Later, so that another sheet or screen can take the entry first.
    releasing.set(id, window.setTimeout(() => {
      releasing.delete(id);
      if (entry().sheet === id) history.back();
    }, 0));
  };
}
