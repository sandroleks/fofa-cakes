// Whether this version of Fofa may still save. A phone can come back after weeks with an old copy of the
// app, and the database may have changed since. The server says which version is the oldest that still
// works, in a small file that nobody keeps (public/oldest.json).
//
// Until it has answered, nothing is sent; she sees her cakes and can type meanwhile. Without an answer,
// as without a connection, nothing is blocked.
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
  }
}

const ask = () => fetch('/oldest.json', { cache: 'no-store' }).then((answer): unknown => answer.json()).catch(() => null);
const isTooOld = (answer: unknown) =>
  typeof answer === 'object' && answer !== null && 'oldest' in answer && Number(answer.oldest) > VERSION;

/** `asking`: not known yet, so nothing may be sent. */
export function useOldest(): { asking: boolean; tooOld: boolean } {
  const [state, setState] = useState({ asking: true, tooOld: false });
  useEffect(() => {
    let asked = 0;
    const look = (answer: Promise<unknown>) => {
      asked = Date.now();
      setState((old) => (old.asking ? old : { ...old, asking: true }));
      const settle = () => setState((old) => (old.asking ? { ...old, asking: false } : old));
      const timer = window.setTimeout(settle, WAIT);
      // Also when it comes late.
      void answer.then((found) => {
        window.clearTimeout(timer);
        if (isTooOld(found)) setState({ asking: false, tooOld: true });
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
