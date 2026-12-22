// Changing a cake's price, from the moment she is done typing to the answer of the
// database. Showing, keeping and sending the change is the store's work. This adds
// what is particular to a price: the message with Undo, the question when another
// device changed it too, and a price from a moment without a connection, which the
// store doesn't take.
//
// It lives above the screens, because all of that can come after she has left the cake.
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { useLocation } from 'wouter';
import { allDrafts, dropDraft, keepDraft } from '../../data/drafts';
import { useAccount, useSave, useWorkspace, type SaveOutcome, type SaveProblem } from '../../data/store';
import { samePrice } from '../../domain/price';
import { sameCake } from '../../domain/recipe';
import type { Cake, ShownCake } from '../../domain/types';
import { useToast } from '../../ui/Toast';
import { ChangedElsewhere, type Conflict } from './ChangedElsewhere';

/** Null means the suggested price. */
type Price = number | null;

interface Prices {
  /** The cake with her price, also while that can't be saved yet. */
  withPrice(cake: ShownCake): ShownCake;
  /** Her price waits on this phone for the connection. */
  isKept(cake: Cake): boolean;
  /** Goes up when a half-typed price no longer counts, as after Undo. */
  turn(cake: Cake): number;
  /**
   * Saves her price. `from` is the cake as she saw it when she began, so that a
   * change made elsewhere since then is noticed.
   */
  change(from: ShownCake, price: Price): void;
}

const PricesContext = createContext<Prices | null>(null);

export function usePrices(): Prices {
  const prices = useContext(PricesContext);
  if (!prices) throw new Error('usePrices needs a PricesProvider around it');
  return prices;
}

/** The changes to one cake's price during this visit. */
interface Changes {
  /** Counts them, so that only the newest one speaks. */
  number: number;
  /** The price before the first one that isn't saved yet. */
  start: Price;
}

interface Waiting {
  from: ShownCake;
  price: Price;
}

/** What drafts of prices that wait for the connection are called. */
const KEPT = 'price';

/** She may be on another screen by the time it is saved, or go there while she reads it. */
function Saved({ cake }: { cake: Cake }) {
  const [location] = useLocation();
  return location === `/cakes/${cake.id}` ? 'Price saved' : `${cake.name}: price saved`;
}

export function PricesProvider({ children }: { children: ReactNode }) {
  const { cakes, costOf } = useWorkspace();
  const { account, canSave } = useAccount();
  const save = useSave();
  const toast = useToast();
  /** One question at a time. The others wait. */
  const [questions, setQuestions] = useState<readonly Conflict[]>([]);
  const [waiting, setWaiting] = useState<Record<string, Waiting>>({});
  const [turns, setTurns] = useState<Record<string, number>>({});
  const changes = useRef(new Map<string, Changes>());
  const now = useRef({ cakes, canSave, costOf });
  useLayoutEffect(() => { now.current = { cakes, canSave, costOf }; });
  const latest = useCallback((id: string) => now.current.cakes.find((cake) => cake.id === id), []);

  const dropTyped = useCallback((id: string) => setTurns((all) => ({ ...all, [id]: (all[id] ?? 0) + 1 })), []);
  const forget = useCallback((cake: ShownCake) => void dropDraft(account.id, cake.id, cake.after), [account.id]);

  /** The store takes no changes without a connection, so the price waits here, and on the phone. */
  const keep = useCallback((from: ShownCake, price: Price) => {
    setWaiting((all) => ({ ...all, [from.id]: { from: all[from.id]?.from ?? from, price } }));
    void keepDraft(account.id, { ...from, myPrice: price }, KEPT);
  }, [account.id]);

  /** `quiet`: she took something back, so there is nothing to undo. */
  const change = useCallback((from: ShownCake, price: Price, quiet = false): void => {
    if (!now.current.canSave) {
      keep(from, price);
      return;
    }
    const { id } = from;
    const shown = latest(id);
    // The same content with a newer version is her own earlier save, not someone else's change.
    const base = shown && sameCake(shown, from) ? shown : from;
    const before = changes.current.get(id);
    const number = (before?.number ?? 0) + 1;
    const start = shown?.after && before ? before.start : from.myPrice;
    changes.current.set(id, { number, start });
    const isNewest = () => changes.current.get(id)!.number === number;

    const saved = (cake: ShownCake) => {
      if (quiet || !isNewest()) return;
      toast({
        text: <Saved cake={cake} />,
        about: id,
        undo: () => {
          dropTyped(id);
          // From the newest version, whatever happened to the cake since.
          change(latest(id) ?? cake, from.myPrice, true);
        },
      });
    };
    const heard = (result: SaveOutcome) => {
      // When it waits, or failed, the store or `onProblem` has said so.
      if (result.kind === 'saved') saved(result.cake!);
    };

    const onProblem = (problem: SaveProblem) => {
      const { mine } = problem;
      // A newer price contains this one, and speaks for both.
      if (!isNewest() || !mine) return;
      if (problem.kind === 'refused') {
        forget(mine);
        if (now.current.canSave) toast({ text: problem.message, tone: 'problem' });
        else keep(from, price);
        return;
      }
      const { theirs } = problem;
      const shows = (value: Price) => now.current.costOf({ ...theirs!, myPrice: value }).price;
      if (theirs && (theirs.myPrice === price || samePrice(shows(theirs.myPrice), shows(price)))) {
        // The other device chose the same price.
        forget(mine);
        saved(theirs);
      } else if (theirs && theirs.myPrice === start) {
        // It changed something else, and that stays.
        void save.keepMine({ ...theirs, myPrice: price, after: mine.after }, theirs, { onProblem }).then(heard);
      } else {
        const question: Conflict = {
          name: mine.name,
          theirs,
          mine: { ...(theirs ?? mine), myPrice: price, after: mine.after },
          keepMine: (chosen) => {
            dropTyped(id);
            void save.keepMine(chosen, theirs, {
              // Asking about a deleted cake once is enough: if it can't come back, the shell says so.
              onProblem: (next) => {
                if (next.kind === 'changed-elsewhere' && !next.theirs && !theirs) return;
                onProblem(next);
              },
            }).then(heard);
          },
        };
        setQuestions((all) => [...all, question]);
      }
    };

    void save.cake({ ...base, myPrice: price }, { onProblem }).then(heard);
  }, [dropTyped, forget, keep, latest, save, toast]);

  // Prices that waited when Fofa was closed.
  useEffect(() => {
    let left = false;
    void allDrafts(account.id).then((drafts) => {
      if (left) return;
      for (const { cake } of drafts.filter((draft) => draft.source === KEPT)) {
        const stored = latest(cake.id);
        const from = stored && stored.version === cake.version ? stored : cake;
        setWaiting((all) => ({ [cake.id]: { from, price: cake.myPrice }, ...all }));
      }
    });
    return () => { left = true; };
  }, [account.id, latest]);

  useEffect(() => {
    if (!canSave) return;
    for (const { from, price } of Object.values(waiting)) {
      change(from, price);
      void dropDraft(account.id, from.id, KEPT);
      setWaiting(({ [from.id]: _sent, ...rest }) => rest);
    }
  }, [canSave, waiting, change, account.id]);

  const prices = useMemo<Prices>(() => {
    const known = new WeakMap<Cake, ShownCake>();
    return {
      withPrice(cake) {
        const kept = waiting[cake.id];
        if (!kept) return cake;
        // One object per cake, so that its cost is worked out once.
        if (!known.has(cake)) known.set(cake, { ...cake, myPrice: kept.price });
        return known.get(cake)!;
      },
      isKept: (cake) => cake.id in waiting,
      turn: (cake) => turns[cake.id] ?? 0,
      change: (from, price) => change(from, price),
    };
  }, [waiting, turns, change]);

  const answered = (question: Conflict) => setQuestions((all) => all.filter((other) => other !== question));

  return (
    <PricesContext value={prices}>
      {children}
      <ChangedElsewhere
        conflict={questions[0] ?? null}
        onMine={(question) => {
          const { mine, keepMine } = question;
          answered(question);
          keepMine(mine);
        }}
        onTheirs={(question, shown) => {
          const { mine, theirs } = question;
          answered(question);
          dropTyped(mine.id);
          forget(mine);
          // Also when she only closed the panel: her price isn't lost without a word.
          if (theirs) toast({ text: shown, about: mine.id, undo: () => change(latest(mine.id) ?? theirs, mine.myPrice, true) });
        }}
      />
    </PricesContext>
  );
}
