// The app's use of the browser's history, so that Android's back button always
// goes to the previous screen, and closes an open sheet first.
//
// Each screen is one history entry, and each open sheet one more on top of it.
// The entry says how many sheet steps deep it is; this module keeps that equal
// to the number of sheets that are open. Which screen is drawn is kept here too.
import { useCallback, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'wouter';

interface Entry {
  /** There is an earlier screen of this app to go back to. */
  inApp?: boolean;
  /** Tells screens apart, also two with the same address. */
  key?: string;
  /** Sheet steps above the screen's own entry. */
  depth?: number;
}

interface Layer {
  close: () => void;
}

const entry = (): Entry => (history.state as Entry | null) ?? {};
const depth = () => entry().depth ?? 0;
const screenKey = () => entry().key ?? 'first';
const newKey = () => Math.random().toString(36).slice(2);

/** The open sheets, the lowest first. */
const layers: Layer[] = [];

function closeSheets(from: number) {
  layers.splice(from).reverse().forEach((layer) => layer.close());
}

// Going back takes a moment. Whatever comes meanwhile waits its turn.
let travelling = false;
const waiting: (() => void)[] = [];

function whenArrived(task: () => void) {
  if (travelling) waiting.push(task);
  else task();
}

function travelBack(steps: number) {
  travelling = true;
  history.go(-steps);
}

/** The screen on the glass, or about to be. */
let current = { path: window.location.pathname, screen: screenKey() };
let drawnPath = current.path;
const listeners = new Set<() => void>();
/** Where each screen was scrolled to when she left it. */
const scrolled = new Map<string, number>();
// The browser would scroll before the screen is drawn.
history.scrollRestoration = 'manual';

/** Cakes, Pantry and Menu sit side by side: between them there is no forward or back. */
const TABS = ['/', '/pantry', '/menu'];

type Direction = 'forward' | 'back' | 'none';

/** Draws the screen the history now points at. */
function draw(direction: Direction) {
  const next = { path: window.location.pathname, screen: screenKey() };
  if (next.path === current.path && next.screen === current.screen) return;
  const sideways = TABS.includes(next.path) && TABS.includes(current.path);
  scrolled.set(current.screen, window.scrollY);
  current = next;
  const top = direction === 'back' ? scrolled.get(next.screen) ?? 0 : 0;
  const show = () => {
    drawnPath = window.location.pathname;
    listeners.forEach((listener) => listener());
  };

  const moves = direction !== 'none' && typeof document.startViewTransition === 'function'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (moves) {
    document.documentElement.dataset.direction = sideways ? 'sideways' : direction;
    const transition = document.startViewTransition(() => {
      flushSync(show);
      window.scrollTo(0, top);
    });
    // Skipped transitions, as in a hidden tab, are fine.
    transition.ready.catch(() => {});
  } else {
    show();
    // React has drawn the screen by the time this runs.
    queueMicrotask(() => window.scrollTo(0, top));
  }
}

window.addEventListener('popstate', () => {
  if (travelling) {
    travelling = false;
  } else if (depth() > layers.length) {
    // Forward, onto the step of a sheet that is gone.
    travelBack(depth() - layers.length);
  } else {
    closeSheets(depth());
  }
  draw('back');
  while (!travelling && waiting.length > 0) waiting.shift()!();
});

// A sheet's step left from before a reload: there is no sheet for it any more.
if (depth() > 0) travelBack(depth());

export interface NavigateOptions {
  replace?: boolean;
}

/** Opens a screen. Open sheets close, and leave no step behind. */
export function navigate(to: string | URL, { replace = false }: NavigateOptions = {}): void {
  whenArrived(() => {
    // The new screen may take the lowest sheet's step; a replaced one may not.
    const extra = replace ? depth() : depth() - 1;
    closeSheets(0);
    const write = () => {
      const { inApp, key } = entry();
      if (replace) history.replaceState({ inApp, key }, '', to);
      else if (depth() > 0) history.replaceState({ inApp: true, key: newKey() }, '', to);
      else history.pushState({ inApp: true, key: newKey() }, '', to);
      // Tapping the page she is on takes her to its top.
      if (!replace && window.location.pathname === current.path) window.scrollTo(0, 0);
      draw(replace ? 'none' : 'forward');
    };
    if (extra > 0) {
      waiting.unshift(write);
      travelBack(extra);
    } else {
      write();
    }
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** wouter's location hook, set on <Router>. */
export function useAppLocation(): [string, typeof navigate] {
  const path = useSyncExternalStore(subscribe, () => drawnPath);
  return [path, navigate];
}

/**
 * Goes to the previous screen, past any open sheets. A screen opened directly
 * goes to `fallback` instead.
 */
export function useBack(fallback: string): () => void {
  const [, go] = useLocation();
  return useCallback(() => {
    whenArrived(() => {
      const sheets = depth();
      closeSheets(0);
      if (entry().inApp) {
        travelBack(sheets + 1);
      } else if (sheets > 0) {
        waiting.unshift(() => go(fallback, { replace: true }));
        travelBack(sheets);
      } else {
        go(fallback, { replace: true });
      }
    });
  }, [fallback, go]);
}

/** Adds or removes sheet steps until they match the open sheets. */
function addSteps() {
  while (depth() < layers.length) history.pushState({ ...entry(), depth: depth() + 1 }, '');
}

function removeSteps() {
  if (depth() > layers.length) travelBack(depth() - layers.length);
}

/**
 * Gives an open sheet its own history step and calls `close` when she goes back
 * past it, or leaves the screen. Returns the function that gives the step up.
 */
export function holdStep(close: () => void): () => void {
  const layer = { close };
  layers.push(layer);
  whenArrived(addSteps);
  return () => {
    const at = layers.indexOf(layer);
    if (at >= 0) layers.splice(at, 1);
    // Later, so that a sheet closing or opening at the same moment counts too.
    window.setTimeout(() => whenArrived(removeSteps), 0);
  };
}
