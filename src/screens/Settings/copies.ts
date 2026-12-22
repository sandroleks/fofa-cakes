// Saving a copy of everything as a file, and when she last did. Fofa can't see where the file ends up:
// Android says that sharing succeeded as soon as she picks an app, and a download can fail unseen.
// So a copy counts only when she says that it is there. All of this is kept on this phone only.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { withLimit } from '../../data/limit';
import { useAccount, useConnection, useWorkspace } from '../../data/store';
import { copyOf, isEmptyAccount } from '../../import/backup';
import { useToast } from '../../ui/Toast';

/** A copy that was made, and that nobody has seen yet. */
interface Asking {
  how: 'shared' | 'downloaded';
  name: string;
  madeAt: string;
  /** How old what is in it was by then, if it wasn't new. */
  asOf?: string;
}

interface Copies {
  /** The day of the last copy that she has seen, as an ISO time. */
  last?: string;
  /** Since when this phone has had cakes to save. */
  since: string;
  asking?: Asking;
}

const DAY = 24 * 60 * 60 * 1000;
const MONTH = 30 * DAY;
/**
 * How long getting the newest data may take, in ms. Sharing has to begin within five seconds of her
 * tap, or the browser refuses it.
 */
const FRESH = 4000;
/** A share that hasn't answered by then may never do so. */
const SILENT = 3000;

const keyOf = (accountId: string) => `fofa-copy/${accountId}`;
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isAsking = (value: unknown): value is Asking => {
  const asking = value as Partial<Asking> | undefined;
  return typeof asking === 'object' && asking !== null && (asking.how === 'shared' || asking.how === 'downloaded')
    && typeof asking.name === 'string' && isTime(asking.madeAt) && (asking.asOf === undefined || isTime(asking.asOf));
};

/** By account, so that Undo from another screen reaches whoever shows it. */
const known = new Map<string, Copies>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

function read(accountId: string): Copies {
  const seen = known.get(accountId);
  if (seen) return seen;
  let copies: Copies = { since: new Date().toISOString() };
  try {
    const value = JSON.parse(localStorage.getItem(keyOf(accountId)) ?? 'null') as Partial<Copies> | null;
    if (value && isTime(value.since)) {
      copies = { since: value.since, ...(isTime(value.last) && { last: value.last }), ...(isAsking(value.asking) && { asking: value.asking }) };
    } else localStorage.setItem(keyOf(accountId), JSON.stringify(copies));
  } catch {
    // Storage refused, or damaged: then she isn't reminded.
  }
  known.set(accountId, copies);
  return copies;
}

function write(accountId: string, copies: Copies) {
  known.set(accountId, copies);
  try {
    localStorage.setItem(keyOf(accountId), JSON.stringify(copies));
  } catch {
    // It is known until she closes Fofa.
  }
  listeners.forEach((listener) => listener());
}

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' });
const days = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const times = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
/** "22 December 2026" */
export const dayText = (time: string) => dates.format(new Date(time));
/** "22 December", and with the year if it is another one. */
export const shortDay = (time: string) => (new Date(time).getFullYear() === new Date().getFullYear() ? days.format(new Date(time)) : dayText(time));
/** "14:05 today", or "14:05 on 20 December" */
export function momentText(time: string): string {
  const date = new Date(time);
  return `${times.format(date)} ${date.toDateString() === new Date().toDateString() ? 'today' : `on ${days.format(date)}`}`;
}

function download(file: File) {
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

function canShare(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** What there is to say about the copy she has asked for. */
export type CopyStep =
  | { kind: 'making' }
  /** Whether it is where it should be. */
  | ({ kind: 'asking' } & Asking)
  /** Shared, and she hasn't found it yet. */
  | { kind: 'later' }
  /** She looked in her downloads, and it isn't there. */
  | { kind: 'not there' }
  /** Read back, it wasn't what she has. No file was made. */
  | { kind: 'not right' };

export function useCopies() {
  const { account: { id } } = useAccount();
  const { notice, refresh } = useConnection();
  const workspace = useWorkspace();
  const client = useQueryClient();
  const toast = useToast();
  const copies = useSyncExternalStore(subscribe, () => read(id));
  /** What is said instead of the question. `null` leaves room for it. */
  const [said, setSaid] = useState<Exclude<CopyStep, { kind: 'asking' }> | 'nothing' | null>(null);
  const making = useRef(false);
  /** Only the newest copy speaks. */
  const turn = useRef(0);
  const latest = useRef(workspace);
  useLayoutEffect(() => { latest.current = workspace; });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const some = !isEmptyAccount(workspace);
  /** When this phone last heard from the database. */
  const heard = () => new Date(client.getQueryState(['workspace', id])?.dataUpdatedAt || Date.now()).toISOString();
  const asking = copies.asking && Date.now() - Date.parse(copies.asking.madeAt) < DAY ? copies.asking : undefined;
  const step: CopyStep | null = said === 'nothing' ? null : said ?? (asking ? { kind: 'asking', ...asking } : null);

  const save = async () => {
    if (making.current) return;
    making.current = true;
    const mine = ++turn.current;
    const before = read(id).asking;
    window.clearTimeout(timer.current);
    setSaid({ kind: 'making' });
    try {
      const fresh = notice !== 'offline' && await withLimit(refresh(), false, FRESH);
      // Once the page has it, too.
      await new Promise((resolve) => setTimeout(resolve));
      const now = new Date();
      const asOf = fresh ? undefined : heard();
      const { text, problems } = await copyOf(latest.current, now.toISOString(), asOf);
      if (problems.length > 0) {
        // Never a file that she would trust for nothing.
        console.error(problems);
        setSaid({ kind: 'not right' });
        return;
      }
      // Text, because Android refuses to share a .json, and doesn't say so beforehand.
      // Her own day, not the one in London. Sweden writes it as 2026-12-22.
      const file = new File([text], `fofa-${now.toLocaleDateString('sv-SE')}.txt`, { type: 'text/plain' });
      const made = { name: file.name, madeAt: now.toISOString(), ...(asOf && { asOf }) };
      const ask = (next: Asking) => write(id, { ...read(id), asking: next });
      const viaDownload = () => {
        download(file);
        ask({ how: 'downloaded', ...made });
        setSaid(null);
      };
      if (!canShare(file)) {
        viaDownload();
        return;
      }
      const sharing = navigator.share({ files: [file] });
      // Remembered at once: Android may close Fofa while she is in the other app.
      ask({ how: 'shared', ...made });
      setSaid('nothing');
      const show = () => { if (mine === turn.current) setSaid(null); };
      timer.current = window.setTimeout(show, SILENT);
      // Not awaited: it may never answer, and must not stand in the way of another copy.
      void sharing.then(show, (problem: unknown) => {
        if (mine !== turn.current) return;
        window.clearTimeout(timer.current);
        if (problem instanceof DOMException && problem.name === 'AbortError') {
          // She changed her mind.
          write(id, { ...read(id), asking: before });
          setSaid(null);
        } else viaDownload(); // Not shared a second time: that would need another tap.
      });
    } finally {
      making.current = false;
    }
  };

  return {
    last: copies.last,
    /** There is something to save. */
    some,
    /** A month has passed without one. */
    due: some && Date.now() - Date.parse(copies.last ?? copies.since) > MONTH,
    /** What a copy would be like now, when the newest data can't be had. */
    asOf: notice !== null ? heard() : undefined,
    step,
    save,
    /** Is the copy there? */
    answer(isThere: boolean) {
      if (!asking) return;
      const before = read(id);
      const { asking: _asked, ...rest } = before;
      if (isThere) {
        // It is as old as what is in it, however late she looks.
        write(id, { ...rest, last: asking.asOf ?? asking.madeAt });
        toast({
          text: asking.how === 'shared' ? 'Noted as your last copy'
            : 'Noted as your last copy. Send it to yourself too, in case you lose your phone.',
          undo: () => write(id, before),
        });
      } else if (asking.how === 'shared') {
        setSaid({ kind: 'later' });
      } else {
        write(id, rest);
        setSaid({ kind: 'not there' });
      }
    },
  };
}
