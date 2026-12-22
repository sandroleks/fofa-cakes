import { useState, type ChangeEvent } from 'react';
import { supabase } from '../data/client';
import { isUntouchedSample, LEGACY_STORAGE_KEY, parseLegacy, type ImportData } from '../import/legacy';
import { moveToAccount, type MoveReport } from '../import/move';

/** Reads, and never changes, what the old app left on this phone. */
function findOldData(): ImportData | null {
  try {
    const json = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!json) return null;
    const data = parseLegacy(json);
    return isUntouchedSample(data) ? null : data;
  } catch {
    return null;
  }
}

const count = (data: ImportData) => `${data.cakes.length} cakes and ${data.ingredients.length} ingredients`;

export function MoveData({ onMoved }: { onMoved: () => Promise<void> }) {
  const [found, setFound] = useState(() => {
    const data = findOldData();
    return data && { data, where: 'on this phone' };
  });
  const [report, setReport] = useState<MoveReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setReport(null);
    setError('');
    try {
      setFound({ data: parseLegacy(await file.text()), where: 'in this file' });
    } catch (problem) {
      setFound(null);
      setError(problem instanceof Error ? problem.message : 'Couldn’t read that file.');
    }
  };

  const move = async (data: ImportData) => {
    setBusy(true);
    setError('');
    try {
      setReport(await moveToAccount(supabase, data));
      await onMoved();
    } catch {
      setError('Couldn’t finish moving. Check your connection and try again. Nothing will be added twice.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h2>Move old data</h2>
      {found && !report && (
        <>
          <p>Found {count(found.data)} {found.where}.</p>
          <button type="button" disabled={busy} onClick={() => move(found.data)}>
            {busy ? 'Moving…' : 'Move to my account'}
          </button>
        </>
      )}
      {report && report.problems.length === 0 && <p>All {report.cakes} cakes moved, and everything matches.</p>}
      {report && report.problems.length > 0 && (
        <div role="alert">
          <p>Some things need checking:</p>
          <ul>{report.problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
        </div>
      )}
      {report && report.issues.length > 0 && (
        <>
          <p>These were already incomplete:</p>
          <ul>{report.issues.map((issue, index) => <li key={index}>{issue.where}: {issue.message}</li>)}</ul>
        </>
      )}
      <label>Or choose a backup file<input type="file" accept=".json,application/json" onChange={chooseFile} /></label>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
