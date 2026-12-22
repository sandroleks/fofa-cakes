// Changing a cake's price: the message with Undo. Showing, keeping and sending the change is
// the store's work, and the questions about it are in PriceQuestions.
//
// It lives above the screens, because an answer or Undo can come after she has left the cake.
import {
  createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, type ReactNode,
} from 'react';
import { useLocation } from 'wouter';
import { useSave, useSaveState, useWorkspace, type SaveOutcome } from '../../data/store';
import type { Cake, ShownCake } from '../../domain/types';
import { useToast } from '../../ui/Toast';

/** Null means the suggested price. */
export type Price = number | null;

interface Prices {
  /** Saves the price she is done choosing. `from` is the cake as it was when she began. */
  change(from: ShownCake, price: Price): void;
  /** Says what became of a price, with an Undo that brings `before` back. */
  tell(id: string, before: Price, outcome: Promise<SaveOutcome>): void;
}

const PricesContext = createContext<Prices | null>(null);

export function usePrices(): Prices {
  const prices = useContext(PricesContext);
  if (!prices) throw new Error('usePrices needs a PricesProvider around it');
  return prices;
}

/** She may be on another screen by the time it is saved, or go there while she reads it. */
function About({ cake, text }: { cake: Cake; text: string }) {
  const [location] = useLocation();
  return location === `/cakes/${cake.id}` ? text : `${cake.name}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

export function PricesProvider({ children }: { children: ReactNode }) {
  const { cakes } = useWorkspace();
  const { kept } = useSaveState();
  const save = useSave();
  const toast = useToast();
  const now = useRef({ cakes, kept });
  useLayoutEffect(() => { now.current = { cakes, kept }; });
  /** Counts the changes to each cake's price, so that only the newest one speaks. */
  const newest = useRef(new Map<string, number>());

  const tell = useCallback((id: string, before: Price, outcome: Promise<SaveOutcome>) => {
    const next = () => newest.current.set(id, (newest.current.get(id) ?? 0) + 1).get(id);
    const number = next();
    const isNewest = () => newest.current.get(id) === number;
    void outcome.then((result) => {
      // About a problem the app's own notice speaks, or a question.
      if ((result.kind !== 'saved' && result.kind !== 'waiting') || !result.cake || !isNewest()) return;
      const { cake } = result;
      // The notice says that this phone couldn't keep it.
      if (result.kind === 'waiting' && !now.current.kept) return;
      toast({
        text: <About cake={cake} text={result.kind === 'saved' ? 'Price saved' : 'Kept on this phone'} />,
        about: id,
        undo: () => {
          // From the cake as it was saved, so that a newer price from another device is noticed.
          // A newer one of her own is on screen already, and is what she takes back too.
          const from = isNewest() ? cake : now.current.cakes.find((item) => item.id === id) ?? cake;
          next();
          void save.price(from, before);
        },
      });
    });
  }, [save, toast]);

  const prices = useMemo<Prices>(() => ({
    change: (from, price) => tell(from.id, from.myPrice, save.price(from, price)), tell,
  }), [save, tell]);
  return <PricesContext value={prices}>{children}</PricesContext>;
}
