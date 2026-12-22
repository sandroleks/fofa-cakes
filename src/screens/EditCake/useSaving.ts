// From Save to the answer, and what becomes of her version when it is refused, or when another
// device was faster. Nothing here is lost: her version stays in the form, and on the phone.
import { useEffect, useRef, useState } from 'react';
import { useSave, useSaveState, type SaveOutcome, type SaveProblem } from '../../data/store';
import { sameCake } from '../../domain/recipe';
import type { Cake, ShownCake } from '../../domain/types';
import { navigate, useBack } from '../../ui/history';
import { useToast } from '../../ui/Toast';
import { onStored } from './editing';
import { cameFrom, reopen } from './opening';
import type { Editing, Start } from './useRecipe';

/** Another device changed the recipe too, or deleted the cake. */
type Question = Extract<SaveProblem, { kind: 'changed-elsewhere' }>;

export function useSaving(start: Start, editing: Editing) {
  const { recipe: { cake }, stored, latest, dirty, began, goOnFrom, putOn, keep, drop } = editing;
  const { id } = cake;
  const isNew = start.cake.version === 0;
  const save = useSave();
  const { tryNow } = useSaveState();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState('');
  /** A save without an answer: the cake as it waits on this phone. */
  const [waiting, setWaiting] = useState<ShownCake | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  /** The change of hers that failed, by its mark. It is also kept elsewhere until she saves or gives up. */
  const failed = useRef(start.failed);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const back = useBack(isNew ? '/' : `/cakes/${id}`);
  /** On to the cake's own page, without leaving the form behind in the history. */
  const openCake = (cakeId: string) => {
    const path = `/cakes/${cakeId}`;
    if (!isNew && (cameFrom(path) ?? true)) back();
    else navigate(path, { replace: true });
  };

  const arrived = (sent: Cake, now: ShownCake) => {
    toast({
      text: `${sent.name} saved`,
      ahead: true,
      // An evening of entering cakes goes on from here.
      next: isNew && here.current && sameCake(latest.current.cake, sent)
        // In the place of this cake's page, so that back goes to the list from each of them.
        ? { text: 'Add another', run: () => navigate('/cakes/new', { replace: window.location.pathname === `/cakes/${sent.id}` }) }
        : undefined,
    });
    // Also when she leaves now: Undo in a message may bring her recipe back.
    goOnFrom(now, sent);
    if (!here.current) return;
    setBusy(false);
    setWaiting(null);
    failed.current = undefined;
    if (sameCake(latest.current.cake, sent)) openCake(sent.id);
    // She has typed on. That isn't saved yet, and goes on from what is.
    else keep();
  };

  const onProblem = (problem: SaveProblem) => {
    const { mine } = problem;
    setWaiting(null);
    if (problem.kind === 'changed-elsewhere' && problem.theirs) {
      const { theirs } = problem;
      const merged = onStored(latest.current.cake, began.current, theirs);
      if (merged) {
        // Only something else was changed there, such as the price: both stay.
        putOn({ ...merged, after: problem.mine.after });
        began.current = theirs;
        keep();
        void settle(merged, save.keepMine({ ...merged, after: problem.mine.after }, theirs, { onProblem }));
        return;
      }
    }
    setBusy(false);
    if (mine) {
      failed.current = mine.after;
      goOnFrom(mine);
      // With the mark of what failed, so that a later save clears both, also after a restart.
      keep();
    }
    if (problem.kind === 'refused') setRefused(problem.message);
    else setQuestion(problem);
  };

  /** Counts the saves, so that only the last one speaks. */
  const turn = useRef(0);
  const settle = async (sent: Cake, outcome: Promise<SaveOutcome>) => {
    const mine = turn.current += 1;
    setBusy(true);
    setRefused('');
    const result = await outcome;
    if (mine !== turn.current) return;
    if (result.kind === 'saved') arrived(sent, result.cake!);
    else if (result.kind === 'waiting' && here.current) {
      // It is safe on this phone, and is sent again. The shell says so.
      setBusy(false);
      goOnFrom(result.cake!, sent);
      setWaiting(result.cake!);
    }
  };

  // The change that waited has arrived by itself. (One that failed goes to `onProblem`.)
  const itself = waiting !== null && stored !== undefined && stored.after !== waiting.after && sameCake(stored, waiting);
  useEffect(() => { if (itself) arrived(waiting, stored); }, [itself]);

  const giveUp = (given: ShownCake, problem?: ShownCake) => {
    if (problem) void save.giveUp(problem);
    drop(given);
  };
  /** Undo brings this version back, unless she has begun another one since. */
  const takeBack = (given: ShownCake, instead?: Cake) => {
    const base = began.current;
    return () => reopen(given, { base, instead });
  };

  return {
    busy,
    refused,
    question,
    /** The last save didn't arrive. */
    again: refused !== '' || waiting !== null,
    here,
    takeBack,

    /** The form is complete. */
    async submit() {
      if (waiting && sameCake(cake, waiting)) {
        setBusy(true);
        tryNow();
        // The answer comes through the workspace. Without one she can press again.
        window.setTimeout(() => setBusy(false), 3000);
        return;
      }
      if (!dirty && refused === '') {
        openCake(id);
        return;
      }
      const name = cake.name.trim();
      if (name !== cake.name) putOn({ ...latest.current.cake, name });
      // First of all on this phone. The saver clears it once this very version is stored.
      keep();
      const { cake: sent } = latest.current;
      await settle(sent, save.cake(sent, { onProblem }));
    },

    keepMine() {
      const { theirs, mine } = question!;
      setQuestion(null);
      const now = latest.current.cake;
      if (theirs) {
        // The price and the rest that this form doesn't show are the other device's.
        const { myPrice, description, weightLabel, onMenu } = theirs;
        const hers = { ...now, myPrice, description, weightLabel, onMenu };
        putOn(hers);
        void settle(hers, save.keepMine({ ...hers, after: mine.after }, theirs, { onProblem }));
        return;
      }
      // The old one stays deleted, and hers goes on as another cake.
      const { after: _after, ...rest } = now;
      const copy: Cake = { ...rest, id: crypto.randomUUID(), legacyId: null, version: 0 };
      putOn(copy);
      began.current = undefined;
      keep();
      void settle(copy, save.cake(copy, { onProblem }));
      giveUp(now, mine);
    },

    takeTheirs() {
      const { theirs, mine } = question!;
      const given = latest.current.cake;
      setQuestion(null);
      giveUp(given, mine);
      toast({ text: theirs ? 'Kept the other device’s version' : 'Changes discarded', about: id, undo: takeBack(given) });
      if (theirs) openCake(id);
      else navigate('/', { replace: true });
    },

    closeQuestion: () => setQuestion(null),

    /** She presses Cancel. The page goes back by itself. */
    cancel() {
      // What is being saved can't be taken back here. What she typed since stays on the phone.
      if (!dirty || busy) return;
      const given = latest.current.cake;
      // A version that failed is also in a message of its own.
      giveUp(given, failed.current !== undefined && failed.current === given.after ? given : undefined);
      toast({ text: 'Changes discarded', about: id, undo: takeBack(given) });
    },
  };
}
