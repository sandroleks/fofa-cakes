// The copy of Fofa for starting without a connection, and moving to a new version (sw.ts).
//
// A new version comes by itself, and never interrupts her. It is loaded quietly, and moves in when nobody
// is disturbed: while she hasn't touched anything since Fofa opened or came back, or when she goes to
// another app. Not over anything she is in the middle of (`mayMove`). When there was no such moment, the
// shell says in one line that it is ready, with "Update".
import { useSyncExternalStore } from 'react';
import { runningScript } from './running';

/** How often to look for a new version when she comes back to Fofa, in ms. */
const LOOK = 60 * 1000;
/** After this long the page is loaded again anyway, in ms. */
const ANSWER = 4000;
const PLACE = 'fofa-place';
/** The versions that have moved on by themselves in this visit. Each does so once: there is no loop. */
const MOVED = 'fofa-moved';

let registration: ServiceWorkerRegistration | undefined;
let ready = false;
/** On the way to the new version in this tab: she tapped "Update", or nobody is disturbed by it. */
let moving: 'hers' | 'itself' | null = null;
/** Since Fofa opened, or since she came back to it. */
let touched = false;
/** Something in the shell would be interrupted. */
let busy = false;
const listeners = new Set<() => void>();
const tellShell = () => listeners.forEach((listener) => listener());

function offer(there: boolean) {
  ready = there;
  consider();
  tellShell();
}

for (const event of ['pointerdown', 'keydown', 'wheel']) {
  window.addEventListener(event, () => { touched = true; }, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') touched = false;
  // Also when she is back: the phone may have frozen Fofa before it could move.
  consider();
});

/** Besides what the shell knows: a field in use, a panel, a value that can't stay as it is, Google, or a copy on its way. */
const mayMove = () => (document.visibilityState === 'hidden' || !touched) && !busy
  && !document.activeElement?.matches('input, textarea, select')
  && !document.querySelector('dialog[open], [aria-invalid=true], [aria-busy=true], [data-working]');

function hasMoved(note = false): boolean {
  try {
    const before = sessionStorage.getItem(MOVED) ?? '';
    if (note) sessionStorage.setItem(MOVED, `${before} ${runningScript()}`);
    return before.includes(String(runningScript()));
  } catch {
    return true; // no way to tell: only she decides
  }
}

function consider() {
  if (!ready || moving || !mayMove() || hasMoved()) return;
  moving = 'itself';
  move();
}

/** From the shell: she is in the middle of something. */
export function setBusy(now: boolean): void {
  busy = now;
  consider();
}

/**
 * Tells a worker that this page has started. It says whether this is its version: then a waiting one
 * moves in without a word, because nothing changes for her. Undefined without an answer.
 */
function tell(worker: ServiceWorker): Promise<boolean | undefined> {
  const script = runningScript();
  if (!script) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => resolve(data === true);
    worker.postMessage({ started: script }, [port2]);
    window.setTimeout(resolve, 5000);
  });
}

/**
 * As soon as anything of Fofa stands on the screen. Without this word the worker takes the start for
 * one that failed, and after two of them it asks the network for another version (sw.ts).
 */
export function started(): void {
  const worker = navigator.serviceWorker?.controller;
  if (worker) void tell(worker);
}

/** Keeps a copy of this version on the phone, and looks for newer ones. */
export async function keepCopy(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || registration) return;
  const { serviceWorker } = navigator;
  serviceWorker.addEventListener('controllerchange', () => {
    if (moving) arrive();
    // She updated in another tab: this one goes on as it is until she says so. Or it is this very
    // version, as after a first visit.
    else if (serviceWorker.controller) void tell(serviceWorker.controller).then((mine) => { if (mine !== undefined) offer(!mine); });
  });
  try {
    // Never from the browser's own store: it could be an old one.
    registration = await serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  } catch {
    // Refused, or no connection. Fofa works from the network.
  }
  // Some that refuse don't say so.
  if (!registration) return;
  // Once installed, Fofa asks that the phone never clears what she typed to make room. Android and
  // the iPhone decide without a word; elsewhere a browser might ask her, so not there. If the phone
  // says no there is nothing she could do: what she saves is in her account anyway.
  if (window.matchMedia('(display-mode: standalone)').matches) navigator.storage.persist().catch(() => {});

  const arrived = async (worker: ServiceWorker) => {
    const { controller } = serviceWorker;
    if (!controller) return;
    if (!(await tell(worker))) offer(worker.state === 'installed');
    // The one in use clears away what nobody needs any more.
    void tell(controller);
  };
  const follow = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed') void arrived(worker);
  });
  if (registration.waiting) void arrived(registration.waiting);
  follow(registration.installing);
  registration.addEventListener('updatefound', () => follow(registration!.installing));

  // Fofa can stay open for days.
  let looked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - looked < LOOK) return;
    looked = Date.now();
    registration!.update().catch(() => {}); // no connection: next time
  });
}

/**
 * For the rest of a first visit. Safari asks the network for the fonts of that page to its end, and not
 * the worker that has come meanwhile. So the ones for posters and tickets are loaded while there is a
 * connection. From the second start on, the worker has them.
 */
export async function haveFonts(): Promise<void> {
  if (!registration || navigator.serviceWorker.controller) return;
  await new Promise((resolve) => { navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }); });
  // A letter of each alphabet in the copy (vite.config.ts).
  for (const font of ['1em "DM Serif Display"', '1em "Fraunces Variable"', '400 1em "IBM Plex Mono"', '500 1em "IBM Plex Mono"', '600 1em "IBM Plex Mono"']) {
    await document.fonts.load(font, 'aāя').catch(() => {});
  }
}

/** True once a new version is on the phone and waits. */
export const useNewVersion = (): boolean => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}, () => ready && moving !== 'itself');

/** She tapped "Update". She comes back to where she is now. */
export function update(): void {
  moving = 'hers';
  move();
}

function move() {
  try {
    sessionStorage.setItem(PLACE, JSON.stringify({ path: window.location.pathname, top: window.scrollY }));
  } catch {
    // Storage refused: she comes back to the top of the page.
  }
  const waiting = registration?.waiting;
  waiting?.postMessage('update');
  window.setTimeout(arrive, waiting ? ANSWER : 0);
}

/** The new version is in charge, or doesn't answer. */
function arrive() {
  if (moving === 'hers') return window.location.reload();
  if (moving && mayMove() && !hasMoved(true)) return window.location.reload();
  // She has begun something meanwhile.
  moving = null;
  tellShell();
}

/** After an update: scrolls to where she was, as soon as the page is long enough. */
export function returnToPlace(): void {
  let place: { path?: unknown; top?: unknown } | null = null;
  try {
    place = JSON.parse(sessionStorage.getItem(PLACE) ?? 'null');
    sessionStorage.removeItem(PLACE);
  } catch {
    // Storage refused: nothing was noted.
  }
  const top = place?.path === window.location.pathname ? Number(place.top) : 0;
  if (!(top > 0)) return;
  const until = Date.now() + 3000;
  const hers = new AbortController();
  for (const event of ['pointerdown', 'wheel', 'keydown']) window.addEventListener(event, () => hers.abort(), { signal: hers.signal });
  const look = () => {
    if (hers.signal.aborted || Date.now() > until || window.location.pathname !== place!.path) return hers.abort();
    window.scrollTo(0, top);
    if (Math.abs(window.scrollY - top) > 1) requestAnimationFrame(look);
    else hers.abort();
  };
  look();
}
