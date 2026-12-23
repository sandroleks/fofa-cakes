// The app's use of the browser's history, so that Android's back button always
// goes to the previous screen, and closes an open sheet first.
//
// To move between screens use wouter's <Link> or useLocation (or `navigate`
// below). Never call history.pushState yourself: nothing would be redrawn, and
// the count of sheet steps kept here would be lost.
//
// Each screen is one history entry, and each open sheet one more on top of it.
// The entry says how many sheet steps deep it is; this module keeps that equal
// to the number of sheets that are open. Which screen is drawn is kept here too.
import { useCallback, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'wouter';
import { forgetTap, ignoreDoubleTap, pressedWhileMoving, screenComes, screenKnown } from './doubleTap';
import { dropPictures } from './leaving';
import { isCakePage, isWide } from './wide';

interface Entry {
  /** There is an earlier screen of this app to go back to. */
  inApp?: boolean;
  /** Tells screens apart, also two with the same address. */
  key?: string;
  /** How many screens were opened before it: tells forward from back. */
  at?: number;
  /** Sheet steps above the screen's own entry. */
  depth?: number;
}

interface Layer {
  close: () => void;
}

const entry = (): Entry => (history.state as Entry | null) ?? {};
const depth = () => entry().depth ?? 0;
const screenKey = () => entry().key ?? 'first';
const place = () => entry().at ?? 0;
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
let current = { path: window.location.pathname, screen: screenKey(), at: place() };
let drawnPath = current.path;
const listeners = new Set<() => void>();
/** Where each screen was scrolled to when she left it. */
const scrolled = new Map<string, number>();
// The browser would scroll before the screen is drawn.
history.scrollRestoration = 'manual';

/** Cakes, Pantry and Menu sit side by side: between them there is no forward or back. */
const TABS = ['/', '/pantry', '/menu'];
/** Where each of them was scrolled to, however she comes back to it. */
const tabScrolled = new Map<string, number>();

/** On a wide screen a cake opens beside the list, and only that side changes. */
const besideList = (path: string) => path === '/' || isCakePage(path);

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Direction = 'forward' | 'back' | 'none';

/** Tells the styles how high the head of the new screen is, and its colour: see `::view-transition` in base.css. */
function noteHead() {
  const { style } = document.documentElement;
  const heads = [...document.querySelectorAll('[data-head]')].map((element) => {
    const { backgroundColor, visibility } = getComputedStyle(element);
    return { colour: backgroundColor, bottom: visibility === 'hidden' ? 0 : element.getBoundingClientRect().bottom };
  }).filter(({ colour }) => colour !== 'rgba(0, 0, 0, 0)');
  style.setProperty('--head', heads[0]?.colour ?? 'transparent');
  style.setProperty('--head-height', `${Math.max(0, ...heads.map(({ bottom }) => bottom))}px`);
}

/** The movement between two screens that is on the glass now. */
let moving: ViewTransition | null = null;
// While it runs the browser gives no tap to the page. So a finger ends it: the new screen is there at
// once, and hears of this very tap. It can be scrolled at once, too.
window.addEventListener('pointerdown', (event) => {
  if (!moving) return;
  pressedWhileMoving(event);
  moving.skipTransition();
}, true);

/**
 * Draws the screen the history now points at. `moved`: the browser has already shown it moving.
 * `again`: she has been there before, and finds it as she left it.
 */
function draw(direction: Direction, { moved = false, again = false } = {}) {
  const next = { path: window.location.pathname, screen: screenKey(), at: place() };
  if (next.path === current.path && next.screen === current.screen) return;
  const still = isWide() && besideList(next.path) && besideList(current.path);
  const sideways = TABS.includes(next.path) && TABS.includes(current.path);
  scrolled.set(current.screen, window.scrollY);
  if (TABS.includes(current.path)) tabScrolled.set(current.path, window.scrollY);
  current = next;
  // A tab is found as she left it from anywhere.
  const top = (again ? scrolled.get(next.screen) : tabScrolled.get(next.path)) ?? 0;
  const opens = direction === 'forward' && !again;
  if (opens) screenComes(false);
  else screenKnown();
  const show = () => {
    drawnPath = window.location.pathname;
    listeners.forEach((listener) => listener());
    if (opens) screenComes(true);
  };

  if (direction !== 'none' && !moved && !still && typeof document.startViewTransition === 'function') {
    document.documentElement.dataset.direction = sideways ? 'sideways' : direction;
    const transition = document.startViewTransition(() => {
      dropPictures();
      flushSync(show);
      window.scrollTo(0, top);
      noteHead();
    });
    moving = transition;
    void transition.finished.finally(() => { if (moving === transition) moving = null; });
    // Skipped transitions, as in a hidden tab, are fine.
    transition.ready.catch(() => {});
  } else {
    show();
    // React has drawn the screen by the time this runs.
    queueMicrotask(() => window.scrollTo(0, top));
  }
}

window.addEventListener('popstate', (event) => {
  if (travelling) {
    travelling = false;
  } else if (depth() > layers.length) {
    // Forward, onto the step of a sheet that is gone.
    travelBack(depth() - layers.length);
  } else {
    forgetTap();
    closeSheets(depth());
  }
  // Android's and iOS's back gestures may have animated the change themselves.
  draw(place() > current.at ? 'forward' : 'back', { moved: event.hasUAVisualTransition, again: true });
  while (!travelling && waiting.length > 0) waiting.shift()!();
});

// A sheet's step left from before a reload: there is no sheet for it any more.
if (depth() > 0) travelBack(depth());

export interface NavigateOptions {
  replace?: boolean;
}

/** Closes the sheets and goes to the top, leaving history as it was before them. */
function toTop() {
  const sheets = depth();
  closeSheets(0);
  // A list beside something else scrolls by itself.
  const list = TABS.includes(current.path) ? document.querySelector('[data-scrolls]') : null;
  const scroll = () => (list ?? window).scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  if (sheets > 0) {
    waiting.unshift(scroll);
    travelBack(sheets);
  } else {
    scroll();
  }
}

/**
 * Opens a screen. Open sheets close, and leave no step behind. Opening the screen
 * she is already on adds nothing: it goes to its top.
 */
export function navigate(to: string | URL, { replace = false }: NavigateOptions = {}): void {
  whenArrived(() => {
    const target = new URL(to, window.location.href);
    const { pathname, search, hash } = window.location;
    if (target.pathname === pathname && target.search === search && target.hash === hash) {
      toTop();
      return;
    }
    // The new screen may take the lowest sheet's step; a replaced one may not.
    const extra = replace ? depth() : depth() - 1;
    closeSheets(0);
    const write = () => {
      const { inApp, key, at } = entry();
      const opened = { inApp: true, key: newKey(), at: place() + 1 };
      if (replace) history.replaceState({ inApp, key, at }, '', to);
      else if (depth() > 0) history.replaceState(opened, '', to);
      else history.pushState(opened, '', to);
      // The second tap of a double tap would land on whatever the new screen has in that place. Where
      // she goes back, as Cancel and Back do after a reload, a second tap means the next step back.
      if (!replace) ignoreDoubleTap();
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
