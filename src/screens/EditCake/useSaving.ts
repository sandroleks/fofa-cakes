// From Save to the answer, and what becomes of her version when it is refused, or when another
// device was faster. Nothing here is lost: her version stays in the form, and on the phone.
import { useEffect, useRef, useState } from 'react';
import { useSave, useSaveState, type SaveOutcome, type SaveProblem } from '../../data/store';
import { sameCake } from '../../domain/recipe';
import type { Cake, ShownCake } from '../../domain/types';
import { navigate, useBack } from '../../ui/history';
import { useToast } from '../../ui/Toast';
import { arrived, asAnother, chosen, goOn, hasArrived, notSaved, type Form } from './form';
import { cameFrom, reopen } from './opening';
import type { Editing, Start } from './useRecipe';

/** Another device changed the recipe too, or deleted the cake. */
type Question = Extract<SaveProblem, { kind: 'changed-elsewhere' }>;

export function useSaving(start: Start, editing: Editing) {
  const { recipe: { cake }, stored, latest, dirty, began, sentOff, putOn, keep, keepLeft, drop } = editing;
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
  /** The last one that was sent. Whether it arrived isn't always known. */
  const sent = useRef<Cake>(undefined);
  const formNow = (): Form => ({ cake: latest.current.cake, began: began.current, sent: sent.current, failed: failed.current });
  const take = (form: Form) => {
    putOn(form.cake);
    began.current = form.began;
    failed.current = form.failed;
  };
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

  const onArrival = (sent: Cake, now: ShownCake) => {
    const { cake: before } = latest.current;
    const { form, isDone } = arrived(formNow(), sent, now);
    toast({
      text: `${sent.name} saved`,
      ahead: true,
      // An evening of entering cakes goes on from here.
      next: isNew && here.current && isDone
        // In the place of this cake's page, so that back goes to the list from each of them.
        ? { text: 'Add another', on: `/cakes/${sent.id}`, run: () => navigate('/cakes/new', { replace: window.location.pathname === `/cakes/${sent.id}` }) }
        : undefined,
    });
    // Also when she leaves now: Undo in a message may bring her recipe back.
    take(form);
    sentOff(form.began!);
    if (!here.current) {
      // She had typed on. That is only on the phone now, and goes on from what is saved.
      if (!isDone) keepLeft(before);
      return;
    }
    setBusy(false);
    setWaiting(null);
    if (isDone) openCake(sent.id);
    // She has typed on. That isn't saved yet, and goes on from what is.
    else keep();
  };

  const onProblem = (problem: SaveProblem) => {
    setWaiting(null);
    const { form, again } = notSaved(formNow(), problem);
    take(form);
    if (again) {
      keep();
      void settle(form.cake, save.keepMine(form.cake, again, { onProblem }));
      return;
    }
    setBusy(false);
    if (problem.mine) keep();
    if (problem.kind === 'refused') setRefused(problem.message);
    else setQuestion(problem);
  };

  const settle = async (cakeSent: Cake, outcome: Promise<SaveOutcome>) => {
    sent.current = cakeSent;
    setBusy(true);
    setRefused('');
    const result = await outcome;
    if (result.kind === 'saved') onArrival(cakeSent, result.cake!);
    else if (result.kind === 'waiting' && here.current) {
      // It is safe on this phone, and is sent again. The shell says so.
      setBusy(false);
      take(goOn(formNow(), result.cake!));
      sentOff(result.cake!);
      setWaiting(result.cake!);
    }
  };

  // The change that waited has arrived by itself. (One that failed goes to `onProblem`.)
  const itself = hasArrived(waiting, stored);
  useEffect(() => { if (itself) onArrival(waiting!, stored); }, [itself]);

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
      const { cake: hers } = latest.current;
      await settle(hers, save.cake(hers, { onProblem }));
    },

    keepMine() {
      const { theirs, mine } = question!;
      setQuestion(null);
      const now = latest.current.cake;
      if (theirs) {
        const form = chosen(formNow(), theirs, mine);
        const hers = form.cake;
        take(form);
        void settle(hers, save.keepMine(hers, theirs, { onProblem }));
        return;
      }
      // The old one stays deleted, and hers goes on as another cake.
      const form = asAnother(formNow(), crypto.randomUUID());
      const copy = form.cake;
      take(form);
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
