// The copy of Fofa for starting without a connection, and moving to a new version (sw.ts).
//
// A new version never interrupts her: it is loaded quietly and then waits. The shell says so in one
// line, and only "Update" there loads the page again. Otherwise the next start from closed has it.
import { useSyncExternalStore } from 'react';

/** How often to look for a new version when she comes back to Fofa, in ms. */
const LOOK = 30 * 60 * 1000;
/** After this long the page is loaded again anyway, in ms. */
const ANSWER = 4000;
const PLACE = 'fofa-place';

let registration: ServiceWorkerRegistration | undefined;
let ready = false;
/** She has tapped "Update" in this tab. */
let updating = false;
const listeners = new Set<() => void>();

function found() {
  ready = true;
  listeners.forEach((listener) => listener());
}

/** Keeps a copy of this version on the phone, and looks for newer ones. */
export async function keepCopy(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || registration) return;
  const { serviceWorker } = navigator;
  // On a first visit there is nothing older to replace.
  let had = serviceWorker.controller !== null;
  serviceWorker.addEventListener('controllerchange', () => {
    if (updating) window.location.reload();
    // She updated in another tab. This one goes on as it is until she says so.
    else if (had) found();
    had = true;
  });
  try {
    // Never from the browser's own store: it could be an old one.
    registration = await serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  } catch {
    return; // Refused, or no connection. Fofa works from the network.
  }
  // Once installed, Fofa asks that the phone never clears what she typed to make room. Android
  // agrees without a word; elsewhere a browser might ask her, so not there.
  if (window.matchMedia('(display-mode: standalone)').matches) navigator.storage.persist().catch(() => {});

  const follow = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed' && serviceWorker.controller) found();
  });
  if (registration.waiting && serviceWorker.controller) found();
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

/** True once a new version is on the phone and waits. */
export const useNewVersion = (): boolean => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}, () => ready);

/** She tapped "Update". She comes back to where she is now. */
export function update(): void {
  updating = true;
  try {
    sessionStorage.setItem(PLACE, JSON.stringify({ path: window.location.pathname, top: window.scrollY }));
  } catch {
    // Storage refused: she comes back to the top of the page.
  }
  const waiting = registration?.waiting;
  waiting?.postMessage('update');
  window.setTimeout(() => window.location.reload(), waiting ? ANSWER : 0);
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
