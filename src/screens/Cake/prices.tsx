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
import { About, useToast } from '../../ui/Toast';

/** Null means the suggested price. */
export type Price = number | null;

interface Prices {
  /** Saves the price she is done choosing. `from` is the cake as it was when she began. */
  change(from: ShownCake, price: Price): void;
  /** Says what became of `price`, which she has just saved, with an Undo that brings `before` back. */
  tell(id: string, price: Price, before: Price, outcome: Promise<SaveOutcome>): void;
}

const PricesContext = createContext<Prices | null>(null);

export function usePrices(): Prices {
  const prices = useContext(PricesContext);
  if (!prices) throw new Error('usePrices needs a PricesProvider around it');
  return prices;
}

/** She may be on another screen by the time it is saved, or go there while she reads it. */
function Message({ cake, text }: { cake: Cake; text: string }) {
  const [location] = useLocation();
  // In a form there is no room for a name beside its buttons.
  if (location === `/cakes/${cake.id}` || /^\/cakes\/(new|[^/]+\/edit)$/.test(location)) return text;
  return <About name={cake.name}>: {text.charAt(0).toLowerCase()}{text.slice(1)}</About>;
}

export function PricesProvider({ children }: { children: ReactNode }) {
  const { cakes } = useWorkspace();
  const { kept } = useSaveState();
  const save = useSave();
  const toast = useToast();
  const now = useRef({ cakes, kept });
  useLayoutEffect(() => { now.current = { cakes, kept }; });
  /** The last price she chose for each cake, and which of her changes that was: only the newest one speaks. */
  const chosen = useRef(new Map<string, { number: number; price: Price }>());

  const tell = useCallback((id: string, price: Price, before: Price, outcome: Promise<SaveOutcome>) => {
    const next = (to: Price) => {
      const number = (chosen.current.get(id)?.number ?? 0) + 1;
      chosen.current.set(id, { number, price: to });
      return number;
    };
    const number = next(price);
    const isNewest = () => chosen.current.get(id)!.number === number;
    void outcome.then((result) => {
      // About a problem the app's own notice speaks, or a question.
      if ((result.kind !== 'saved' && result.kind !== 'waiting') || !result.cake || !isNewest()) return;
      const { cake } = result;
      // The notice says that this phone couldn't keep it.
      if (result.kind === 'waiting' && !now.current.kept) return;
      toast({
        text: <Message cake={cake} text={result.kind === 'saved' ? 'Price saved' : 'Kept on this phone'} />,
        about: id,
        undo: () => {
          // From the cake as this price was saved, so that a newer one from another device is noticed.
          // Only a newer price of her own is taken back along with it: when it is the one on screen.
          // While it is in question, or was refused, the screen shows a price that isn't hers.
          const shown = now.current.cakes.find((item) => item.id === id);
          const from = !isNewest() && shown?.myPrice === chosen.current.get(id)!.price ? shown : cake;
          next(before);
          void save.price(from, before);
        },
      });
    });
  }, [save, toast]);

  const prices = useMemo<Prices>(() => ({
    change: (from, price) => tell(from.id, price, from.myPrice, save.price(from, price)), tell,
  }), [save, tell]);
  return <PricesContext value={prices}>{children}</PricesContext>;
}
