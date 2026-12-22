// What is hers, in her own hands: a copy of everything, what she deleted, and the way back from a copy.
import { ArchiveRestore, Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAccount, useConnection, useWorkspace } from '../../data/store';
import { CopyError, isEmptyAccount, readCopy, type Copy } from '../../import/backup';
import { Card } from '../../ui/Card';
import { ActionRow, ActionRows } from '../ActionRow';
import { CopyQuestion } from './CopyQuestion';
import { dayText, momentText, useCopies } from './copies';
import { RestoreSheet } from './RestoreSheet';
import styles from './Settings.module.css';

export function YourData() {
  const workspace = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const { last, some, due, asOf, step, save, answer } = useCopies();
  const [copy, setCopy] = useState<Copy | null>(null);
  const [wrong, setWrong] = useState('');

  const offline = !canSave && notice !== null;
  const open = async (file: File) => {
    setWrong('');
    try {
      setCopy(await readCopy(await file.text()));
    } catch (problem) {
      setWrong(problem instanceof CopyError ? problem.message : 'Couldn’t read this file. Try again.');
    }
  };

  return (
    <Card large className={styles.data}>
      <h2>Your data</h2>
      <ActionRows>
        <ActionRow
          icon={Download} title="Save a copy" disabled={!some} onClick={save}
          note={some ? (
            <>
              {last && <b>Last copy: {dayText(last)}{due && '. Time for a new one.'}</b>}
              Your cakes, ingredients and usual costs. Not recently deleted ones or unfinished recipes.
              {asOf && ` You’re offline, so the copy is as of ${momentText(asOf)}.`}
            </>
          ) : 'As soon as you have a cake or an ingredient'}
        />
        <div className={styles.under}><CopyQuestion step={step} onAnswer={answer} /></div>
        <ActionRow icon={Trash2} title="Recently deleted" href="/settings/deleted" />
        {isEmptyAccount(workspace) && !offline
          && <ActionRow icon={ArchiveRestore} title="Restore from a copy" note="Choose the file you saved" onFile={open} />}
      </ActionRows>
      {!isEmptyAccount(workspace) && <p className={styles.hint}>A copy can only be restored into an empty account.</p>}
      {isEmptyAccount(workspace) && offline && <p className={styles.hint}>You can restore a copy when you’re back online.</p>}
      {/* Always there, so that screen readers notice what appears inside. */}
      <div aria-live="assertive">{wrong && <p role="alert" className={styles.problem}>{wrong}</p>}</div>
      {copy && <RestoreSheet copy={copy} onClose={() => setCopy(null)} />}
    </Card>
  );
}
