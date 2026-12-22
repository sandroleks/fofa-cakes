// From the chosen file to her cakes: what is in it, bringing it back, and whether all of it arrived.
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../data/client';
import { withLimit } from '../../data/limit';
import { useConnection } from '../../data/store';
import { NotEmptyError, restorer, type Copy } from '../../import/backup';
import type { MoveReport } from '../../import/move';
import { Button } from '../../ui/Button';
import { navigate } from '../../ui/history';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { dayText } from './copies';
import styles from './Settings.module.css';

/** How long restoring may take, in ms. */
const LIMIT = 30_000;

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });
/** At most four by name, so that she knows it is the right copy. */
const someOf = (names: string[]) => listed.format(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function success({ cakes, ingredients }: MoveReport): string {
  if (cakes === 0) return `Your ${plural(ingredients, 'ingredient')} ${ingredients === 1 ? 'is' : 'are'} back.`;
  if (cakes === 1) return 'Your cake is back, and its price is the same.';
  return `Your ${cakes} cakes are back, and every price is the same.`;
}

/** What went wrong, and whether trying again can help. */
function reason(problem: unknown): { text: string; again: boolean } {
  if (problem instanceof NotEmptyError) {
    return { text: 'Your account already has cakes or ingredients, so nothing was restored.', again: false };
  }
  // A code means the database answered, so the connection isn't the cause.
  const refused = typeof problem === 'object' && problem !== null && 'code' in problem && Boolean(problem.code);
  return refused
    ? { text: 'Couldn’t restore this copy. Your file is unchanged.', again: true }
    : { text: 'Couldn’t finish. Check your connection and try again. Nothing is added twice.', again: true };
}

export function RestoreSheet({ copy, onClose }: { copy: Copy; onClose: () => void }) {
  const { refresh } = useConnection();
  const toast = useToast();
  const [restore] = useState(() => restorer(supabase, copy));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; again: boolean } | null>(null);
  const [report, setReport] = useState<MoveReport | null>(null);
  /** She may close the panel meanwhile. Then a message tells her. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const { cakes, ingredients, issues } = copy.data;

  const start = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const done = await withLimit(restore().then((value) => ({ value }), (error: unknown) => ({ error })), { error: undefined as unknown }, LIMIT);
      if ('error' in done) throw done.error;
      await refresh();
      setReport(done.value);
      if (!here.current) {
        toast(done.value.problems.length === 0 ? { text: success(done.value) }
          : { text: 'Your cakes are back, but some things differ from the copy. Please check them.', tone: 'problem' });
      }
    } catch (error) {
      console.error(error);
      setProblem(reason(error));
      if (!here.current) toast({ text: reason(error).text, tone: 'problem' });
    } finally {
      setBusy(false);
    }
  };

  const title = !report ? 'Restore this copy?' : report.problems.length === 0 ? 'Everything is back' : 'Please check these';
  return (
    <Sheet title={title} open onClose={onClose}>
      {!report && (
        <div>
          <p className={styles.count}>
            {[cakes.length > 0 && plural(cakes.length, 'cake'), ingredients.length > 0 && plural(ingredients.length, 'ingredient')].filter(Boolean).join(' and ')}
          </p>
          <p className={styles.hint}>{copy.savedAt ? `Saved on ${dayText(copy.savedAt)}` : 'From an older copy'}, with your usual costs.</p>
          {cakes.length > 0 && <p className={styles.names}>{someOf(cakes.map(({ name }) => name))}</p>}
        </div>
      )}
      <div role="status">
        {report && report.problems.length === 0 && <p className={styles.count}>{success(report)}</p>}
        {report && report.problems.length > 0 && (
          <>
            <p>Your cakes are back, but these differ from the copy:</p>
            <ul className={styles.list}>{report.problems.map((text) => <li key={text}>{text.replaceAll('\'', '’')}</li>)}</ul>
          </>
        )}
      </div>
      {issues.length > 0 && (
        <div className={styles.hint}>
          <p>{report ? 'Still to complete:' : 'Not complete in the copy either:'}</p>
          <ul className={styles.list}>{issues.map(({ where, message }, index) => <li key={index}>{where}: {message}</li>)}</ul>
        </div>
      )}
      <div aria-live="assertive">{problem && <p role="alert" className={styles.problem}>{problem.text}</p>}</div>
      {report
        ? <Button full onClick={() => navigate('/')}>See your cakes</Button>
        : problem && !problem.again
          ? <Button full onClick={() => { void refresh(); onClose(); }}>Got it</Button>
          : <Button full data-autofocus busy={busy && 'Restoring…'} onClick={start}>{problem ? 'Try again' : 'Restore'}</Button>}
    </Sheet>
  );
}
