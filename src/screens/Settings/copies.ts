// Saving a copy of everything as a file, and when she last did. Fofa can't see her files, so it counts
// a copy only when the phone says it was shared, or when she says that it is there. That day is kept
// on this phone only.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useAccount, useConnection, useWorkspace } from '../../data/store';
import { copyOf, isEmptyAccount } from '../../import/backup';
import { useToast } from '../../ui/Toast';

interface Copies {
  /** When she last saved one, as an ISO time. */
  last?: string;
  /** Since when this phone has had cakes to save. */
  since: string;
}

const MONTH = 30 * 24 * 60 * 60 * 1000;
const keyOf = (accountId: string) => `fofa-copy/${accountId}`;
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

function read(accountId: string): Copies {
  const fresh = { since: new Date().toISOString() };
  try {
    const value = JSON.parse(localStorage.getItem(keyOf(accountId)) ?? 'null') as Partial<Copies> | null;
    if (value && isTime(value.since)) return { since: value.since, ...(isTime(value.last) && { last: value.last }) };
    localStorage.setItem(keyOf(accountId), JSON.stringify(fresh));
  } catch {
    // Storage refused, or damaged: then she isn't reminded.
  }
  return fresh;
}

function write(accountId: string, copies: Copies) {
  try {
    localStorage.setItem(keyOf(accountId), JSON.stringify(copies));
  } catch {
    // The file is there all the same.
  }
}

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' });
const days = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const times = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
/** "22 December 2026" */
export const dayText = (time: string) => dates.format(new Date(time));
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

/** What there is to say about the copy she has just asked for. */
export type CopyStep =
  /** It was downloaded, as far as Fofa knows. */
  | { kind: 'asking'; name: string }
  /** She looked, and it isn't. */
  | { kind: 'not there' }
  /** Read back, it wasn't what she has. No file was made. */
  | { kind: 'not right' };

export function useCopies() {
  const { account } = useAccount();
  const { notice } = useConnection();
  const workspace = useWorkspace();
  const client = useQueryClient();
  const toast = useToast();
  const [copies, setCopies] = useState(() => read(account.id));
  const [step, setStep] = useState<CopyStep | null>(null);
  const making = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const some = !isEmptyAccount(workspace);
  /** Without a connection, the copy is only as fresh as what this phone has. */
  const heard = client.getQueryState(['workspace', account.id])?.dataUpdatedAt;
  const asOf = notice !== null && heard ? new Date(heard).toISOString() : undefined;

  /** Now it is known that there is one. */
  const count = () => {
    const next = { ...copies, last: new Date().toISOString() };
    write(account.id, next);
    if (here.current) setCopies(next);
  };

  const save = async () => {
    if (making.current) return;
    making.current = true;
    setStep(null);
    try {
      const now = new Date();
      const { text, problems } = await copyOf(workspace, now.toISOString(), asOf);
      if (problems.length > 0) {
        // Never a file that she would trust for nothing.
        console.error(problems);
        setStep({ kind: 'not right' });
        return;
      }
      // Her own day, not the one in London. Sweden writes it as 2026-12-22.
      const name = `fofa-${now.toLocaleDateString('sv-SE')}`;
      const file = new File([text], `${name}.json`, { type: 'application/json' });
      // Android shares no .json files. The same text comes back just as well.
      const shareable = [file, new File([text], `${name}.txt`, { type: 'text/plain' })].find(canShare);
      if (shareable) {
        try {
          await navigator.share({ files: [shareable] });
          count();
          toast({ text: 'Copy shared' });
          return;
        } catch (problem) {
          // She changed her mind.
          if (problem instanceof DOMException && problem.name === 'AbortError') return;
          // The phone doesn't take it after all: the other way, then.
        }
      }
      download(file);
      setStep({ kind: 'asking', name: file.name });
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
    asOf,
    step,
    save,
    /** Is the file in her downloads? */
    answer(isThere: boolean) {
      setStep(isThere ? null : { kind: 'not there' });
      if (!isThere) return;
      count();
      toast({ text: 'Send the file to yourself too, in case you lose your phone.' });
    },
  };
}
