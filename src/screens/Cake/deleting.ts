// Deleting a cake: it goes from her list at once, with what she hadn't saved of it, and both come
// back with Undo.
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { draftsFor, keepDraft, type Draft } from '../../data/drafts';
import { useAccount, useSave, useWorkspace } from '../../data/store';
import { sameCake } from '../../domain/recipe';
import type { ShownCake } from '../../domain/types';
import { navigate, useBack } from '../../ui/history';
import { useToast } from '../../ui/Toast';
import { cameFrom } from '../EditCake/opening';
import { dropUnfinished } from '../EditCake/useDraft';

/** Cakes whose page is on its way out. */
const leaving = new Set<string>();

/** The cake of this page. One she is deleting stays on the glass until the list is there. */
export function useCakeHere(id: string): ShownCake | undefined {
  const cake = useWorkspace().cakes.find((item) => item.id === id);
  const last = useRef(cake);
  if (cake) last.current = cake;
  useEffect(() => () => { leaving.delete(id); }, [id]);
  return cake ?? (leaving.has(id) && last.current?.id === id ? last.current : undefined);
}

/** `text` draws the message. */
export function useDeleteCake(text: (cake: ShownCake) => ReactNode): (cake: ShownCake) => void {
  const { account } = useAccount();
  const save = useSave();
  const toast = useToast();
  const back = useBack('/');
  return useCallback((cake) => {
    const { id } = cake;
    let undone = false;
    let gone: Draft[] = [];
    leaving.add(id);
    const deleted = save.remove('cakes', id);
    // The list takes the place of this page, so that Back never leads to a cake that isn't there.
    if (cameFrom('/')) back();
    else navigate('/', { replace: true });

    // Her unsaved versions go only once the cake is really deleted: a refusal must cost her nothing.
    // While it waits for the connection they stay on the phone, unseen.
    void deleted.then(async ({ kind }) => {
      // The app says that it couldn't be deleted, in the place of this message.
      if (kind === 'refused') withdraw();
      if (kind !== 'saved' || undone) return;
      const found = await draftsFor(account.id, id);
      if (undone) return;
      gone = found;
      for (const draft of found) {
        // One that failed also waits in a message.
        if (draft.source !== 'edit') void save.giveUp(draft.cake);
        void dropUnfinished(account.id, draft.cake, draft.source);
      }
    });
    const withdraw = toast({
      text: text(cake),
      about: id,
      undo: () => {
        undone = true;
        for (const { cake: unsaved, source, base } of gone) void keepDraft(account.id, unsaved, source, undefined, base);
        void save.restore('cakes', id).then(async (restored) => {
          if (restored.kind !== 'saved' || !restored.cake || gone.length === 0) return;
          // Deleting and restoring gave the cake a new version. Hers goes on from that one, or saving
          // it would ask her about a change that nobody made.
          const { version } = restored.cake;
          const now = await draftsFor(account.id, id);
          for (const { cake: unsaved, source, base } of gone) {
            const untouched = now.some((draft) => draft.source === source && sameCake(draft.cake, unsaved));
            if (!untouched || unsaved.version !== cake.version) continue;
            void keepDraft(account.id, { ...unsaved, version }, source, undefined, base && { ...base, version });
          }
        });
      },
    });
  }, [account.id, save, toast, back, text]);
}
