// Changing a cake's price, from the first digit to the answer of the database.
// It lives above the screens, so that the list follows what she types, and an
// answer still finds her after she has gone back to it.
import {
  createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { explain, useSave, useWorkspace } from '../../data/store';
import { sameCake } from '../../domain/recipe';
import type { Cake } from '../../domain/types';
import { useToast } from '../../ui/Toast';
import { ChangedElsewhere, type Conflict } from './ChangedElsewhere';

interface Prices {
  /** The cake with the price she is typing, or that is on its way. */
  withPrice(cake: Cake): Cake;
  /** Shows a price everywhere without saving it. `undefined` shows the stored one again. */
  type(cake: Cake, price: number | null | undefined): void;
  /**
   * Saves her price; null means the suggested one. `from` is the cake as she saw
   * it when she began, so that a change made elsewhere since then is noticed.
   */
  change(from: Cake, price: number | null): void;
}

const PricesContext = createContext<Prices | null>(null);

export function usePrices(): Prices {
  const prices = useContext(PricesContext);
  if (!prices) throw new Error('usePrices needs a PricesProvider around it');
  return prices;
}

interface Shown {
  id: string;
  price: number | null;
}

export function PricesProvider({ children }: { children: ReactNode }) {
  const { cakes } = useWorkspace();
  const save = useSave();
  const toast = useToast();
  const [shown, setShown] = useState<Shown | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const latest = useRef(cakes);
  useLayoutEffect(() => { latest.current = cakes; }, [cakes]);

  const send = useCallback(async (from: Cake, price: number | null, quiet = false) => {
    // The same content with a newer version is her own earlier save, not someone else's change.
    const now = latest.current.find((cake) => cake.id === from.id);
    const base = now && sameCake(now, from) ? now : from;
    const mine = { ...base, myPrice: price };
    const mark = { id: from.id, price };
    setShown(mark);
    const undo = (cake: Cake) => () => send(cake, base.myPrice, true);
    try {
      const result = await save.cake(mine);
      if (result.kind === 'saved') {
        if (!quiet) toast({ text: 'Price saved', undo: undo({ ...mine, version: result.version }) });
      } else if (result.kind === 'changed-elsewhere') {
        const { theirs } = result;
        if (theirs?.myPrice === price) {
          // The other device chose the same price, so there is nothing to ask.
          if (!quiet) toast({ text: 'Price saved', undo: undo(theirs) });
        } else {
          setConflict({ mine, theirs });
        }
      }
      // Anything else is still on its way: the price stays, and the shell says so.
    } catch (problem) {
      toast({ text: explain(problem), tone: 'problem' });
    } finally {
      // Unless she has typed something newer meanwhile.
      setShown((other) => (other === mark ? null : other));
    }
  }, [save, toast]);

  const bringBack = useCallback(async ({ id, myPrice }: Cake) => {
    try {
      await save.restore('cakes', id);
      // Let the restored cake arrive on screen, with the version it has now.
      await new Promise((done) => setTimeout(done));
      const back = latest.current.find((cake) => cake.id === id);
      if (back) await send(back, myPrice);
    } catch (problem) {
      toast({ text: explain(problem), tone: 'problem' });
    }
  }, [save, send, toast]);

  const prices = useMemo<Prices>(() => {
    const changed = new WeakMap<Cake, Cake>();
    return {
      withPrice(cake) {
        if (shown?.id !== cake.id) return cake;
        // One object per cake, so that its cost is worked out once.
        if (!changed.has(cake)) changed.set(cake, { ...cake, myPrice: shown.price });
        return changed.get(cake)!;
      },
      type(cake, price) {
        if (price !== undefined) setShown({ id: cake.id, price });
        else setShown((other) => (other?.id === cake.id ? null : other));
      },
      change: (from, price) => void send(from, price),
    };
  }, [shown, send]);

  return (
    <PricesContext value={prices}>
      {children}
      <ChangedElsewhere
        conflict={conflict}
        onMine={({ mine, theirs }) => {
          setConflict(null);
          if (theirs) void send(theirs, mine.myPrice);
          else void bringBack(mine);
        }}
        onTheirs={({ mine, theirs }) => {
          setConflict(null);
          // Also when she only closed the panel: her price isn't lost without a word.
          if (theirs) toast({ text: 'Kept the other version', undo: () => send(theirs, mine.myPrice, true) });
        }}
      />
    </PricesContext>
  );
}
