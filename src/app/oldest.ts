// Whether this version of Fofa may still save. A phone can come back after weeks with an old copy of the
// app, and the database may have changed since. The server says which version is the oldest that still
// works, in a small file that nobody keeps (public/oldest.json).
//
// Until the server has said yes, nothing is sent, however slow or broken the connection is. She sees her
// cakes and can type meanwhile; it waits on the phone like anything she does without a connection.
//
// A number above this version isn't enough to stop her. It may be a mistake, and then she would never
// get out of it. So this version is too old only if the server's page is another one than the page that
// is running: then there is something to update to.
import { useCallback, useEffect, useRef, useState } from 'react';
import { VERSION } from './version';

/** After this long without an answer the app says that it can't be reached, in ms. */
const LATE = 5000;
/** An answer that takes longer than this doesn't come any more, in ms. */
const LIMIT = 10_000;
/** Then it asks again, after this pause, in ms. */
const AGAIN = 10_000;
/** When she comes back to Fofa after this long, it asks once more, in ms. */
const BACK = 60 * 1000;

declare global {
  interface Window {
    /** Asked for in index.html, beside the app itself. */
    oldest?: Promise<Response | undefined>;
  }
}

/** Undefined when there was no answer, or none that comes from Fofa's server. */
type Verdict = 'fine' | 'too old' | undefined;

const get = (path: string) => fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(LIMIT) }).catch(() => undefined);
const isFofa = (page: string) => page.includes('id="root"');

async function ask(asked: Promise<Response | undefined>): Promise<Verdict> {
  const answer = await Promise.race([asked, new Promise<undefined>((resolve) => { window.setTimeout(resolve, LIMIT); })]);
  const text = await answer?.text().catch(() => undefined);
  if (!answer || text === undefined) return undefined;
  // No such file: the server gives the start page for an address it doesn't know.
  if (answer.status === 404 || (answer.ok && isFofa(text))) return 'fine';
  if (!answer.ok) return undefined;
  let oldest: number;
  try {
    oldest = Number((JSON.parse(text) as { oldest?: unknown }).oldest);
  } catch {
    return undefined; // the sign-in page of a hotel
  }
  if (!(oldest > VERSION)) return 'fine';
  const newest = await get('/index.html');
  const page = newest?.ok ? await newest.text().catch(() => '') : '';
  if (!isFofa(page)) return undefined;
  const script = document.querySelector<HTMLScriptElement>('script[type=module][src]');
  return script && page.includes(`"${new URL(script.src).pathname}"`) ? 'fine' : 'too old';
}

export interface Oldest {
  /** The server hasn't said yes yet, so nothing may be sent. */
  asking: boolean;
  /** It has been asked for so long that she should know. */
  late: boolean;
  tooOld: boolean;
  /** She doesn't want to wait for the next try. */
  again(): void;
}

export function useOldest(): Oldest {
  const [state, setState] = useState({ asking: true, late: false, tooOld: false });
  const look = useRef<(first?: Promise<Response | undefined>) => void>(() => {});
  useEffect(() => {
    let turn = 0;
    let since = 0;
    let timer: number | undefined;
    look.current = async (first) => {
      const mine = ++turn;
      since = Date.now();
      window.clearTimeout(timer);
      setState((old) => ({ ...old, asking: true }));
      timer = window.setTimeout(() => setState((old) => ({ ...old, late: true })), LATE);
      const verdict = await ask(first ?? get('/oldest.json'));
      if (mine !== turn) return;
      window.clearTimeout(timer);
      if (verdict) setState({ asking: false, late: false, tooOld: verdict === 'too old' });
      else {
        setState((old) => ({ ...old, late: true }));
        timer = window.setTimeout(() => look.current(), AGAIN);
      }
    };
    look.current(window.oldest);
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - since > BACK) look.current(); };
    // What she did without a connection goes out now, however long that was.
    const online = () => {
      setState((old) => ({ ...old, late: false })); // it may well work now
      look.current();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', online);
    return () => {
      turn += 1;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', online);
    };
  }, []);
  const again = useCallback(() => look.current(), []);
  return { ...state, again };
}
