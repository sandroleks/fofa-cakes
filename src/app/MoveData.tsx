import { useState, type ChangeEvent } from 'react';
import { supabase } from '../data/client';
import type { Workspace } from '../data/workspace';
import { isUntouchedSample, LEGACY_STORAGE_KEY, parseLegacy, type ImportData } from '../import/legacy';
import { moveToAccount, type MoveReport } from '../import/move';
import { Button } from '../ui/Button';
import styles from './MoveData.module.css';

type Phone = { data: ImportData } | 'unreadable' | null;

/** Reads, and never changes, what the old app left on this phone. */
function readPhone(): Phone {
  let json: string | null;
  try {
    json = localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!json) return null;
  try {
    const data = parseLegacy(json);
    return isUntouchedSample(data) ? null : { data };
  } catch {
    return 'unreadable';
  }
}

/** True when every old cake and every old ingredient is already in the account. */
function alreadyInAccount(data: ImportData, workspace: Workspace): boolean {
  const cakes = new Set(workspace.cakes.map((cake) => cake.legacyId));
  const ingredients = new Set(workspace.ingredients.map((item) => item.legacyId));
  return data.cakes.every((cake) => cakes.has(cake.legacyId))
    && data.ingredients.every((item) => ingredients.has(item.legacyId));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const count = (data: ImportData) =>
  `${plural(data.cakes.length, 'cake')} and ${plural(data.ingredients.length, 'ingredient')}`;

function successText(cakes: number): string {
  if (cakes === 0) return 'Everything moved and matches.';
  if (cakes === 1) return 'Your cake moved, and everything matches.';
  return `All ${cakes} cakes moved, and everything matches.`;
}

/** What the move is doing and what it found. Lives longer than the section that shows it. */
export function useMoveData() {
  const [phone] = useState(readPhone);
  const [chosen, setChosen] = useState<{ data: ImportData; where: string } | null>(null);
  const [report, setReport] = useState<MoveReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return { phone, chosen, setChosen, report, setReport, error, setError, busy, setBusy };
}

export type Moving = ReturnType<typeof useMoveData>;

/** True when this phone holds old data that isn't in the account yet, or a move has something to show. */
export function hasSomethingToMove({ phone, chosen, report, error, busy }: Moving, workspace: Workspace): boolean {
  return busy || chosen !== null || report !== null || error !== ''
    || (phone !== null && phone !== 'unreadable' && !alreadyInAccount(phone.data, workspace));
}

export function MoveData({ workspace, onMoved, state }: {
  workspace: Workspace;
  onMoved: () => Promise<void>;
  state: Moving;
}) {
  const { phone, chosen, setChosen, report, setReport, error, setError, busy, setBusy } = state;

  const offered = chosen ?? (phone && phone !== 'unreadable' && !alreadyInAccount(phone.data, workspace)
    ? { data: phone.data, where: 'on this phone' }
    : null);

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = ''; // so the same file can be chosen again
    if (!file) return;
    setReport(null);
    setError('');
    try {
      const data = parseLegacy(await file.text());
      if (data.cakes.length === 0 && data.ingredients.length === 0) {
        setChosen(null);
        setError('This file has no cakes or ingredients.');
      } else {
        setChosen({ data, where: 'in this file' });
      }
    } catch (problem) {
      setChosen(null);
      setError(problem instanceof Error ? problem.message : 'Couldn’t read that file.');
    }
  };

  const move = async (data: ImportData) => {
    setBusy(true);
    setError('');
    try {
      setReport(await moveToAccount(supabase, data));
      await onMoved();
    } catch (problem) {
      console.error(problem);
      // A code means the database or API answered, so the connection isn't the cause.
      const refused = typeof problem === 'object' && problem !== null && 'code' in problem && Boolean(problem.code);
      setError(refused
        ? 'Couldn’t move your data. Nothing was lost, and your old data is still on this device.'
        : 'Couldn’t finish moving. Check your connection and try again. Nothing will be added twice.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.section}>
      <h2>Move old data</h2>
      {phone === 'unreadable' && (
        <p role="alert" className={styles.problem}>Couldn’t read the old data on this phone. Choose a backup file instead.</p>
      )}
      {offered && !report && (
        <>
          <p>Found {count(offered.data)} {offered.where}.</p>
          <Button busy={busy && 'Moving…'} onClick={() => move(offered.data)}>Move to my account</Button>
        </>
      )}
      {report && report.problems.length === 0 && <p role="status">{successText(report.cakes)}</p>}
      {report && report.problems.length > 0 && (
        <div role="alert">
          <p>Some things need checking:</p>
          <ul className={styles.list}>{report.problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
        </div>
      )}
      {report && report.issues.length > 0 && (
        <>
          <p>These were already incomplete:</p>
          <ul className={styles.list}>{report.issues.map((issue, index) => <li key={index}>{issue.where}: {issue.message}</li>)}</ul>
        </>
      )}
      <label className={styles.file}>{offered && !report ? 'Or choose' : 'Choose'} a backup file<input type="file" accept=".json,application/json" disabled={busy} onChange={chooseFile} /></label>
      {error && <p role="alert" className={styles.problem}>{error}</p>}
    </section>
  );
}
