// Goes on with a restore that was interrupted, at the next start or once its panel is closed, and
// tells her how it ended. This lives above the screens.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { supabase } from '../../data/client';
import { useAccount, useConnection } from '../../data/store';
import type { Copy } from '../../import/backup';
import type { MoveReport } from '../../import/move';
import { restorer, unfinished } from '../../import/restore';
import { useInField } from '../../ui/typing';
import { RestoreSheet } from './RestoreSheet';
import { isHeld, memoryOf, onLeft, timesLeft } from './restoring';

/** How often it looks again while there is no answer, in ms. */
const AGAIN = 10_000;

export function RestoreAgain() {
  const { account, canSave } = useAccount();
  const { refresh } = useConnection();
  const turn = useSyncExternalStore(onLeft, timesLeft);
  /** `report`: it had arrived. Without one nothing has, and she can begin again. */
  const [found, setFound] = useState<{ copy: Copy; report?: MoveReport } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!canSave) return;
    let over = false;
    let timer: number | undefined;
    const look = async () => {
      if (isHeld()) return;
      const memory = memoryOf(account.id);
      try {
        const begun = await unfinished(supabase, memory);
        if (over || !begun) return;
        const report = begun.arrived ? await restorer(supabase, begun.copy, memory)() : undefined;
        await refresh();
        if (!over) setFound({ copy: begun.copy, report });
      } catch (error) {
        // Still not known. The app says itself when it can't be reached.
        console.error(error);
        if (!over) timer = window.setTimeout(() => void look(), AGAIN);
      }
    };
    void look();
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [account.id, canSave, refresh, turn]);

  // A panel takes the focus: never while she types.
  const inField = useInField();
  if (found && !open && !inField) setOpen(true);
  if (!found || !open) return null;
  return (
    <RestoreSheet
      copy={found.copy} report={found.report} again
      onClose={() => {
        setFound(null);
        setOpen(false);
      }}
    />
  );
}
