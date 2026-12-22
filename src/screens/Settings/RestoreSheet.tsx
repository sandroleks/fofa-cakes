// From the chosen file to her cakes: what is in it, bringing it back, and whether all of it arrived.
// It says that everything is back only after comparing all of it, and that something failed only
// when it did. While Fofa doesn't know, it says that.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '../../data/client';
import { withLimit } from '../../data/limit';
import { useAccount, useConnection } from '../../data/store';
import type { Copy } from '../../import/backup';
import type { ImportIssue } from '../../import/legacy';
import type { MoveReport } from '../../import/move';
import { NoAnswerError, NotEmptyError, RefusedError, isSameCopy, restorer } from '../../import/restore';
import { Button } from '../../ui/Button';
import { navigate } from '../../ui/history';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { dayText, momentText, shortDay } from './copies';
import { hold, inTurn, memoryOf } from './restoring';
import styles from './Settings.module.css';

/** How long one try may take, in ms. */
const LIMIT = 30_000;
/** After an answer that got lost, Fofa looks by itself after each of these, in ms. */
const LOOKS = [1000, 3000];

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });
/** At most four by name, so that she knows it is the right copy. */
const someOf = (names: string[]) => listed.format(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** By its day, so that it can't be taken for another copy. */
const nameOf = ({ savedAt }: Copy) => (savedAt ? `the copy of ${shortDay(savedAt)}` : 'the old app’s file');

/** Everything is as in the file. With one of the old app that wasn't clear, that isn't saying much. */
function success(copy: Copy, { cakes, ingredients }: MoveReport): string {
  const from = `from ${nameOf(copy)}`;
  if (cakes === 0) return `Your ${plural(ingredients, 'ingredient')} ${from} ${ingredients === 1 ? 'is' : 'are'} back.`;
  if (cakes === 1) return isExact(copy) ? `Your cake ${from} is back, and its price is the same.` : `Your cake ${from} is back.`;
  return isExact(copy) ? `Your ${cakes} cakes ${from} are back, and every price is the same.` : `Your ${cakes} cakes ${from} are back.`;
}
const isExact = ({ own, data }: Copy) => own || (data.repairs.length === 0 && data.issues.length === 0);

interface Problem {
  text: string;
  /** What pressing again does. Without it there is nothing to try. */
  again?: 'Try again' | 'Check again';
}

function reason(problem: unknown): Problem {
  if (problem instanceof NotEmptyError) return { text: 'Your account already has cakes or ingredients, so nothing was restored.' };
  if (problem instanceof RefusedError) return { text: 'Fofa couldn’t take this copy, so nothing was restored. Your file is unchanged.', again: 'Try again' };
  if (problem instanceof NoAnswerError) {
    return { text: 'No answer yet, so Fofa doesn’t know whether everything arrived. Check your connection. Nothing is added twice.', again: 'Check again' };
  }
  return { text: 'Couldn’t reach Fofa, so nothing was restored yet. Check your connection and try again.', again: 'Try again' };
}

/** `again`: she began this earlier. With `report` it is finished, and only has to be told. */
export function RestoreSheet({ copy, report: known, again, onClose }: {
  copy: Copy;
  report?: MoveReport;
  again?: boolean;
  onClose: () => void;
}) {
  const { account } = useAccount();
  const { refresh } = useConnection();
  const toast = useToast();
  const [memory] = useState(() => memoryOf(account.id));
  const [restore] = useState(() => restorer(supabase, copy, memory));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [report, setReport] = useState<MoveReport | null>(known ?? null);
  /** She may close the panel meanwhile. Then a message tells her. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    const release = hold();
    return () => {
      here.current = false;
      release();
    };
  }, []);

  const { cakes, ingredients, issues, repairs } = copy.data;
  const fine = report !== null && report.problems.length === 0;

  /** One try. A try that hangs may have arrived, once it was sent. */
  const attempt = async (): Promise<MoveReport> => {
    const late = Symbol('late');
    const done = await withLimit<{ value: MoveReport } | { error: unknown } | typeof late>(
      inTurn(account.id, restore).then((value) => ({ value }), (error: unknown) => ({ error })), late, LIMIT,
    );
    if (done === late) {
      const begun = await memory.get();
      throw begun && isSameCopy(begun.copy, copy) ? new NoAnswerError() : new Error('Nothing was sent.');
    }
    if ('error' in done) throw done.error;
    return done.value;
  };

  const start = async () => {
    const release = hold();
    setBusy(true);
    setProblem(null);
    try {
      let done: MoveReport | undefined;
      for (let look = 0; !done; look += 1) {
        try {
          done = await attempt();
        } catch (error) {
          const pause = LOOKS[look];
          if (!(error instanceof NoAnswerError) || pause === undefined) throw error;
          await new Promise((resolve) => setTimeout(resolve, pause));
        }
      }
      await refresh();
      setReport(done);
      if (!here.current) {
        toast(done.problems.length === 0 ? { text: success(copy, done) }
          : { text: `Your cakes from ${nameOf(copy)} are back, but some things differ from it. Please check them.`, tone: 'problem' });
      }
    } catch (error) {
      console.error(error);
      // What is there now is there, whatever became of the rest.
      void refresh();
      setProblem(reason(error));
      if (!here.current && !(error instanceof NoAnswerError)) toast({ text: reason(error).text, tone: 'problem' });
    } finally {
      release();
      setBusy(false);
    }
  };

  const close = () => {
    onClose();
    // What isn't known yet goes on without the panel (RestoreAgain).
    if (busy || report || problem?.again === 'Check again') return;
    // She began it earlier and doesn't want it any more. She still has the file, and her own
    // costs are back already.
    if (again) void memory.clear();
  };

  const title = !report ? 'Restore this copy?'
    : !fine ? 'Please check these' : isExact(copy) ? 'Everything is back' : 'Your cakes are back';
  return (
    <Sheet title={title} open onClose={close}>
      {!report && (
        <div>
          {again && <p className={styles.began}>You began to restore this copy, and nothing of it has arrived.</p>}
          <p className={styles.count}>
            {[cakes.length > 0 && plural(cakes.length, 'cake'), ingredients.length > 0 && plural(ingredients.length, 'ingredient')].filter(Boolean).join(' and ')}
          </p>
          <p className={styles.hint}>
            {copy.savedAt ? `Saved on ${dayText(copy.savedAt)}` : 'From the old app'}
            {copy.asOf && `, as of ${momentText(copy.asOf)}`}, with your usual costs.
          </p>
          {cakes.length > 0 && <p className={styles.names}>{someOf(cakes.map(({ name }) => name))}</p>}
        </div>
      )}
      <div role="status">
        {fine && <p className={styles.count}>{success(copy, report)}</p>}
        {report && !fine && (
          <>
            <p>Your cakes from {nameOf(copy)} are back, but these differ from it:</p>
            <ul className={styles.list}>{report.problems.map((text) => <li key={text}>{text.replaceAll('\'', '’')}</li>)}</ul>
          </>
        )}
      </div>
      <Notes title="Not clear in the file:" notes={repairs} />
      <Notes title={report ? 'Still to complete:' : 'Not complete in the copy either:'} notes={issues} />
      <div aria-live="assertive">{problem && <p role="alert" className={styles.problem}>{problem.text}</p>}</div>
      {report
        ? <Button full onClick={() => navigate('/')}>See your cakes</Button>
        : problem && !problem.again
          ? <Button full onClick={close}>Got it</Button>
          : <Button full data-autofocus busy={busy && 'Restoring…'} onClick={start}>{problem?.again ?? 'Restore'}</Button>}
    </Sheet>
  );
}

function Notes({ title, notes }: { title: ReactNode; notes: readonly ImportIssue[] }) {
  if (notes.length === 0) return null;
  return (
    <div className={styles.hint}>
      <p>{title}</p>
      <ul className={styles.list}>{notes.map(({ where, message }, index) => <li key={index}>{where}: {message}</li>)}</ul>
    </div>
  );
}
