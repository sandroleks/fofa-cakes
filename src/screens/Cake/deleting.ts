// Deleting a cake: it goes from her list at once, with what she hadn't saved of it, and both come
// back with Undo.
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { draftsFor, keepDraft, type Draft } from '../../data/drafts';
import { useAccount, useSave, useWorkspace } from '../../data/store';
import { now } from '../../data/twice';
import type { ShownCake } from '../../domain/types';
import { focusLost, goOnAt, openName } from '../../ui/goOn';
import { navigate, useBack } from '../../ui/history';
import { rowMoves } from '../../ui/rows';
import { useToast } from '../../ui/Toast';
import { isWide } from '../../ui/wide';
import { cameFrom } from '../EditCake/opening';
import { comeBack, draftsBack, goneWith } from '../EditCake/unfinished';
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

/** The card beside this page that is there when its own has gone: the next one, or the last. */
function nextCard(): string | null {
  // Without a row that only fades.
  const cards = [...document.querySelectorAll('[data-both] [data-list] li:not([data-leaving]) a')];
  const at = cards.findIndex((card) => card.hasAttribute('aria-current'));
  return at < 0 ? null : (cards[at + 1] ?? cards[at - 1])?.getAttribute('href') ?? null;
}

/** `text` draws the message. `byKey`: she uses the keyboard, which then goes on in the list beside it. */
export function useDeleteCake(text: (cake: ShownCake) => ReactNode): (cake: ShownCake, byKey?: boolean) => void {
  const { account } = useAccount();
  const save = useSave();
  const toast = useToast();
  const back = useBack('/');
  return useCallback((cake, byKey = false) => {
    const { id } = cake;
    let undone = false;
    let gone: Draft[] = [];
    leaving.add(id);
    const at = now();
    const next = byKey ? nextCard() : null;
    rowMoves(id);
    const deleted = save.remove('cakes', id);
    // The list takes the place of this page, so that Back never leads to a cake that isn't there.
    if (cameFrom('/')) back();
    else navigate('/', { replace: true });
    // Once this page has gone. Going back takes a moment.
    const card = () => (window.location.pathname === '/' ? document.querySelector<HTMLElement>(`[data-list] a[href="${next}"]`) : null);
    if (next) goOnAt(card, () => focusLost('[data-open], dialog'));

    // Her unsaved versions go only once the cake is really deleted: a refusal must cost her nothing.
    // While it waits for the connection they stay on the phone, unseen.
    void deleted.then(async ({ kind }) => {
      // The app says that it couldn't be deleted, in the place of this message.
      if (kind === 'refused') withdraw();
      if (kind !== 'saved' || undone) return;
      const found = goneWith(await draftsFor(account.id, id), at);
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
        const back = draftsFor(account.id, id).then((there) => {
          gone = comeBack(gone, there);
          for (const { cake: unsaved, source, base } of gone) void keepDraft(account.id, unsaved, source, undefined, base);
        });
        rowMoves(id);
        void save.restore('cakes', id).then(async (restored) => {
          await back;
          if (restored.kind !== 'saved' || !restored.cake || gone.length === 0) return;
          for (const draft of draftsBack(gone, await draftsFor(account.id, id), cake, restored.cake)) {
            void keepDraft(account.id, draft.cake, draft.source, undefined, draft.base);
          }
        });
        // Beside the list its place is still empty: there it opens again.
        if (isWide() && window.location.pathname === '/') {
          navigate(`/cakes/${id}`);
          goOnAt(openName, () => focusLost('[data-messages]'));
        }
      },
    });
  }, [account.id, save, toast, back, text]);
}
