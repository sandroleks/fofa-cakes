// Saving a copy of everything as a file, and when she last did. That day is kept on this phone
// only: it is about the file, which is here too.
import { useState } from 'react';
import { useAccount, useWorkspace } from '../../data/store';
import { copyOf } from '../../import/backup';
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
    // The file is saved all the same.
  }
}

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' });
/** "22 December 2026" */
export const dayText = (time: string) => dates.format(new Date(time));

function download(name: string, text: string) {
  const address = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

export function useCopies() {
  const { account } = useAccount();
  const workspace = useWorkspace();
  const toast = useToast();
  const [copies, setCopies] = useState(() => read(account.id));
  const { cakes, ingredients } = workspace;
  const some = cakes.length > 0 || ingredients.some((item) => item.deletedAt === null);

  return {
    last: copies.last,
    /** There is something to save. */
    some,
    /** A month has passed without one. */
    due: some && Date.now() - Date.parse(copies.last ?? copies.since) > MONTH,
    save() {
      const now = new Date();
      const { text, problems } = copyOf(workspace, now.toISOString());
      if (problems.length > 0) {
        // Never a file that she would trust for nothing.
        console.error(problems);
        toast({ text: 'Couldn’t make a complete copy, so none was saved.', tone: 'problem' });
        return;
      }
      // Her own day, not the one in London. Sweden writes it as 2026-12-22.
      download(`fofa-${now.toLocaleDateString('sv-SE')}.json`, text);
      const next = { ...copies, last: now.toISOString() };
      write(account.id, next);
      setCopies(next);
      toast({ text: 'Copy saved in your downloads. Send it to yourself too, in case you lose your phone.' });
    },
  };
}
