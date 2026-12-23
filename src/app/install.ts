// Putting Fofa on the home screen. Chrome offers that by itself too; this keeps its offer for the
// line in Settings. Listening begins with the app, because Chrome says it only once. Safari on an
// iPhone never offers it: there she is shown how to do it herself.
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

/**
 * Safari on an iPhone or iPad, in a tab. Only there `standalone` is false: from the home screen it is
 * true, and elsewhere it is missing. Other browsers on an iPhone, and the ones inside other apps, have
 * no "Version" in their name, and their buttons are in other places.
 */
export const inSafari = (): boolean => (navigator as { standalone?: boolean }).standalone === false
  && window.matchMedia('(pointer: coarse)').matches && /Version\/\S+ .*Safari\//.test(navigator.userAgent);

/**
 * The picture an iPhone shows while Fofa opens from the home screen; without one it is white. It takes
 * one only in the exact size of its screen, so this paints it there and then: plain pink, as the first
 * moment of Fofa itself. Safari looks for it when she adds Fofa.
 */
function paintStart(): void {
  if (!inSafari()) return;
  const canvas = document.createElement('canvas');
  const short = Math.min(window.screen.width, window.screen.height);
  const long = Math.max(window.screen.width, window.screen.height);
  canvas.width = short * window.devicePixelRatio;
  canvas.height = long * window.devicePixelRatio;
  const pen = canvas.getContext('2d');
  if (!pen) return;
  pen.fillStyle = '#ffe6ec';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  const link = document.createElement('link');
  link.rel = 'apple-touch-startup-image';
  link.href = canvas.toDataURL('image/png');
  document.head.append(link);
}
window.addEventListener('load', paintStart);
