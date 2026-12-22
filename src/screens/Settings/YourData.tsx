// What is hers, in her own hands: what she deleted, a copy of everything, and the way back from one.
import { ArchiveRestore, ChevronRight, Download, FileUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAccount, useConnection, useWorkspace } from '../../data/store';
import { isEmptyAccount, readCopy, type Copy } from '../../import/backup';
import { Card } from '../../ui/Card';
import { ActionRow, ActionRows } from '../ActionRow';
import { useUnfinished } from '../EditCake/useDraft';
import { dayText, useCopies } from './copies';
import { RestoreSheet } from './RestoreSheet';
import styles from './Settings.module.css';

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });

export function YourData() {
  const workspace = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const { last, some, due, save } = useCopies();
  const unfinished = useUnfinished();
  const [copy, setCopy] = useState<Copy | null>(null);
  const [wrong, setWrong] = useState(false);

  const offline = !canSave && notice !== null;
  const unsaved = [
    ...unfinished.fresh.map((cake) => cake.name.trim() || 'a new cake'),
    ...workspace.cakes.filter((cake) => unfinished.has(cake.id)).map((cake) => cake.name),
  ];

  const open = async (file: File) => {
    setWrong(false);
    try {
      setCopy(readCopy(await file.text()));
    } catch {
      setWrong(true);
    }
  };

  return (
    <Card large className={styles.data}>
      <h2>Your data</h2>
      <ActionRows>
        <ActionRow icon={Trash2} tint="apricot" title="Recently deleted" note="Bring back a cake or an ingredient" end={ChevronRight} href="/settings/deleted" />
        <ActionRow
          icon={Download} tint="pistachio" title="Save a copy" disabled={!some} onClick={save}
          note={!some ? 'As soon as you have a cake or an ingredient'
            : last ? `Last copy: ${dayText(last)}${due ? '. Time for a new one.' : ''}`
              : 'One file with all your cakes, prices and costs'}
        />
        {!isEmptyAccount(workspace)
          ? <ActionRow icon={ArchiveRestore} tint="lilac" title="Restore from a copy" note="Your account already has cakes, so a copy can’t be restored here." />
          : offline
            ? <ActionRow icon={ArchiveRestore} tint="lilac" title="Restore from a copy" note="You can do this when you’re back online." />
            : <ActionRow icon={ArchiveRestore} tint="lilac" title="Restore from a copy" note="Choose a file you saved from Fofa" end={FileUp} onFile={open} />}
      </ActionRows>
      {/* Always there, so that screen readers notice what appears inside. */}
      <div aria-live="assertive">
        {wrong && <p role="alert" className={styles.problem}>This file isn’t a copy from Fofa. Choose one with a name like fofa-2026-12-22.json.</p>}
      </div>
      {some && unsaved.length > 0 && <p className={styles.hint}>Not in the copy: your unsaved changes to {listed.format(unsaved)}.</p>}
      {some && <p className={styles.hint}>The copy goes to your downloads. Send it to yourself as well, so you still have it if you lose your phone.</p>}
      {copy && <RestoreSheet copy={copy} onClose={() => setCopy(null)} />}
    </Card>
  );
}
