// Whether this version of Fofa may still save. A phone can come back after weeks with an old copy of the
// app, and the database may have changed since. The server says which version is the oldest that still
// works, in a small file that nobody keeps (public/oldest.json).
//
// Until the server has said yes, nothing is sent, however slow or broken the connection is. She sees her
// cakes and can type meanwhile; it waits on the phone like anything she does without a connection.
//
// A yes holds for a day, for this version only. This is for a phone that comes back after weeks, and an
// evening of entering cakes shouldn't stop because of a server that has nothing to do with her data.
// What is left: the database changes within that day, and just then no answer comes. That is accepted,
// because a change of the database has to work with the version before it (see version.ts).
//
// A number above this version isn't enough to stop her. It may be a mistake, and then she would never
// get out of it. So this version is too old only if the server's page is another one than the page that
// is running: then there is something to update to.
import { useCallback, useEffect, useRef, useState } from 'react';
import { VERSION } from './version';

/** After this long without an answer the app says that it can't be reached, in ms. */
const LATE = 5000;
/** With a yes of today she only waits this long for a new one, and hears nothing of it, in ms. */
const MOMENT = 1000;
const DAY = 24 * 60 * 60 * 1000;
const NOTE = 'fofa-fine';
/** An answer that takes longer than this doesn't come any more, in ms. */
const LIMIT = 10_000;
/** Then it asks again, after this pause, in ms; with a yes of today there is no hurry. */
const AGAIN = 10_000;
const NO_HURRY = 5 * 60 * 1000;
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
/** The whole text of a good answer, or undefined. One can also stop halfway, so the limit counts to its end. */
const read = (asked: Promise<Response | undefined>): Promise<string | undefined> => Promise.race([
  asked.then((answer) => (answer?.ok ? answer.text() : undefined)).catch(() => undefined),
  new Promise<undefined>((resolve) => { window.setTimeout(resolve, LIMIT); }),
]);
const isFofa = (page: string) => page.includes('id="root"');

/** The script that is running, as the page names it. Every version has another one. */
const running = () => {
  const script = document.querySelector<HTMLScriptElement>('script[type=module][src]');
  return script && new URL(script.src).pathname;
};

/** Whether this very version has had a yes within the last day. Not from the future: then the clock was wrong. */
function saidToday(): boolean {
  try {
    const { version, script, at } = JSON.parse(localStorage.getItem(NOTE) ?? '{}') as { version?: unknown; script?: unknown; at?: unknown };
    const age = Date.now() - Number(at);
    return version === VERSION && script === running() && age >= 0 && age < DAY;
  } catch {
    return false;
  }
}

function noteVerdict(verdict: 'fine' | 'too old'): void {
  try {
    if (verdict === 'fine') localStorage.setItem(NOTE, JSON.stringify({ version: VERSION, script: running(), at: Date.now() }));
    else localStorage.removeItem(NOTE);
  } catch {
    // Storage refused: it is asked each time.
  }
}

async function ask(asked: Promise<Response | undefined>): Promise<Verdict> {
  const text = await read(asked);
  if (text === undefined) return undefined;
  // A release without the file: vercel.json gives the start page for an address it doesn't know. A 404 is
  // something else, and no answer.
  if (isFofa(text)) return 'fine';
  let oldest: number;
  try {
    oldest = Number((JSON.parse(text) as { oldest?: unknown }).oldest);
  } catch {
    return undefined; // the sign-in page of a hotel
  }
  if (!(oldest > VERSION)) return 'fine';
  const page = await read(get('/index.html'));
  if (page === undefined || !isFofa(page)) return undefined;
  return page.includes(`"${running()}"`) ? 'fine' : 'too old';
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
  const look = useRef<(by?: 'itself', first?: Promise<Response | undefined>) => void>(() => {});
  useEffect(() => {
    let turn = 0;
    let since = 0;
    let timer: number | undefined;
    look.current = async (by, first) => {
      const mine = ++turn;
      since = Date.now();
      window.clearTimeout(timer);
      const today = saidToday();
      // Not in the middle of what she does, when it only asks once more by itself.
      if (!(today && by)) setState((old) => ({ ...old, asking: true }));
      const goOn = () => setState((old) => ({ ...old, ...(today ? { asking: false, late: false } : { late: true }) }));
      timer = window.setTimeout(goOn, today ? MOMENT : LATE);
      const verdict = await ask(first ?? get('/oldest.json'));
      if (mine !== turn) return;
      window.clearTimeout(timer);
      if (verdict) {
        noteVerdict(verdict);
        setState({ asking: false, late: false, tooOld: verdict === 'too old' });
      } else {
        goOn();
        timer = window.setTimeout(() => look.current('itself'), today ? NO_HURRY : AGAIN);
      }
    };
    look.current(undefined, window.oldest);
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
