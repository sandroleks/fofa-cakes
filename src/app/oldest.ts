// Whether this version of Fofa may still save. A phone can come back after weeks with an old copy of the
// app, and the database may have changed since. The server says which version is the oldest that still
// works, in a small file that nobody keeps (public/oldest.json).
//
// Until it has answered, nothing is sent; she sees her cakes and can type meanwhile. Without an answer,
// as without a connection, nothing is blocked. Nor is a page that has just come from the network: there
// is nothing newer, so the number is a mistake, and she would never get out of it. (The build refuses
// such a number, see vite.config.ts.)
import { useEffect, useState } from 'react';
import { VERSION } from './version';

/** How long the answer is waited for, in ms. */
const WAIT = 3000;
/** When she comes back to Fofa after this long, it asks again, in ms. */
const AGAIN = 60 * 1000;

declare global {
  interface Window {
    /** Asked for in index.html, beside the app itself. */
    oldest?: Promise<unknown>;
    /** This page came from the network, not from the copy on the phone (index.html). */
    fromNetwork?: boolean;
  }
}

const ask = () => fetch('/oldest.json', { cache: 'no-store' }).then((answer): unknown => answer.json()).catch(() => null);
const numberIn = (answer: unknown) =>
  (typeof answer === 'object' && answer !== null && 'oldest' in answer ? Number(answer.oldest) || 0 : 0);

/** `asking`: not known yet, so nothing may be sent. */
export function useOldest(): { asking: boolean; tooOld: boolean } {
  const [state, setState] = useState({ asking: true, tooOld: false });
  useEffect(() => {
    let asked = 0;
    let limit = VERSION;
    let isFirst = true;
    const look = (answer: Promise<unknown>) => {
      asked = Date.now();
      setState((old) => (old.asking ? old : { ...old, asking: true }));
      const settle = () => setState((old) => (old.asking ? { ...old, asking: false } : old));
      const timer = window.setTimeout(settle, WAIT);
      // Also when it comes late.
      void answer.then((found) => {
        window.clearTimeout(timer);
        const oldest = numberIn(found);
        if (isFirst && window.fromNetwork) limit = Math.max(limit, oldest);
        isFirst = false;
        if (oldest > limit) setState({ asking: false, tooOld: true });
        else settle();
      });
    };
    look(window.oldest ?? ask());
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - asked > AGAIN) look(ask()); };
    // What she did without a connection goes out now, however long that was.
    const online = () => look(ask());
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', online);
    };
  }, []);
  return state;
}
