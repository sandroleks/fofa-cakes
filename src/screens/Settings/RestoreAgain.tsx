// Goes on with a restore that was interrupted, at the next start or once its panel is closed, and
// tells her how it ended. This lives above the screens.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { supabase } from '../../data/client';
import { useAccount, useConnection } from '../../data/store';
import type { Copy } from '../../import/backup';
import type { MoveReport } from '../../import/move';
import { restorer, unfinished } from '../../import/restore';
import { useInField } from '../../ui/typing';
import { RestoreSheet } from './RestoreSheet';
import { inTurn, isHeld, memoryOf, onHeld } from './restoring';

/** How often it looks again while there is no answer, in ms. */
const AGAIN = 10_000;

export function RestoreAgain() {
  const { account, canSave } = useAccount();
  const { refresh } = useConnection();
  const held = useSyncExternalStore(onHeld, isHeld);
  /** `report`: it had arrived. Without one nothing has, and she can begin again. */
  const [found, setFound] = useState<{ copy: Copy; report?: MoveReport } | null>(null);
  const [open, setOpen] = useState(false);
  const looking = useRef(false);
  /** Counts the looks that failed after a panel had been opened and closed meanwhile. */
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    // Again each time a panel has closed: it may have left something.
    if (!canSave || held) return;
    let timer: number | undefined;
    let stopped = false;
    const look = async () => {
      if (looking.current || stopped) return;
      looking.current = true;
      const memory = memoryOf(account.id);
      try {
        const result = await inTurn(account.id, async () => {
          const begun = await unfinished(supabase, memory);
          if (!begun) return null;
          return { copy: begun.copy, report: begun.arrived ? await restorer(supabase, begun.copy, memory)() : undefined };
        });
        if (!result) return;
        await refresh();
        // Whatever else is open by now: it is told as soon as that is closed.
        setFound(result);
      } catch (error) {
        // Still not known. The app says itself when it can't be reached.
        console.error(error);
        if (stopped) setTurn((count) => count + 1); // the next one was turned away while this one looked
        else timer = window.setTimeout(() => void look(), AGAIN);
      } finally {
        looking.current = false;
      }
    };
    void look();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [account.id, canSave, refresh, held, turn]);

  // A panel takes the focus: never while she types. And never beside another one about a restore,
  // or its "Everything is back" would seem to be about that one.
  const inField = useInField();
  if (found && !open && !inField && !held) setOpen(true);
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
