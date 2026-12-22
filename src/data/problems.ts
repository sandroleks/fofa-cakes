// Who tells her about a change that failed: the screen that took the problem, the
// screen that asks about prices, or else the shell. It reads the saver's queue and
// never changes it.
import { contained, questionOf, type PriceQuestion } from './conflicts';
import type { Entry } from './outbox';
import { reportOf, type Report, type SaveProblem } from './reports';

/** A screen that deals with a problem itself, now or later, for as long as it is there (`enter`). */
export interface Taker {
  screen: object;
  onProblem(problem: SaveProblem): void;
}

/** A change that has failed, with everything about it kept: now someone has to tell her. */
interface Told {
  /** The screen that does. Once it is gone, the shell does. */
  by?: object;
  /** The same object each time, so that a screen can go by it. */
  question?: PriceQuestion;
}

export type Problems = ReturnType<typeof createProblems>;

/** `changed`: there may be something else to say now. */
export function createProblems(changed: () => void) {
  const told = new WeakMap<Entry, Told>();
  /** The screens that are there, of those that take problems. */
  const screens = new Set<object>();
  /** How many screens ask her about prices. */
  let askers = 0;
  let reports: readonly Report[] = [];
  let questions: readonly PriceQuestion[] = [];

  /** A screen that fails to take a problem hasn't taken it. */
  function take(taker: Taker | undefined, problem: SaveProblem): boolean {
    if (!taker || !screens.has(taker.screen)) return false;
    try {
      taker.onProblem(problem);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  return {
    /** Finds out who tells her. `kept`: without that, the shell tells her as well. */
    tell(entry: Entry, taker: Taker | undefined, problem: SaveProblem, kept: boolean) {
      told.set(entry, { by: take(taker, problem) && kept ? taker!.screen : undefined, question: questionOf(entry) });
    },
    /** It failed before the last restart. */
    remember(entry: Entry) {
      told.set(entry, { question: questionOf(entry) });
    },
    isTold: (entry: Entry) => told.has(entry),

    /** Works out what there is to say. `broken`: entries that can't be read any more. */
    update(queue: readonly Entry[], broken: readonly Report[]) {
      const failed = queue.flatMap((entry) => {
        const how = told.get(entry);
        return how ? [{ entry, ...how }] : [];
      });
      reports = [...broken, ...failed.filter(({ by, question }) =>
        !(by && screens.has(by)) && !(question && askers > 0)).map(({ entry }) => reportOf(entry))];
      // A newer price that is still on its way contains an older one, and speaks for both.
      const open = failed
        .filter(({ entry }) => !queue.some((other) => !told.has(other) && contained(other.change).includes(entry.id)))
        .flatMap(({ question }) => question ?? []);
      if (open.length !== questions.length || open.some((one, index) => one !== questions[index])) questions = open;
    },
    /** What the shell tells her: failures that no screen took. */
    reports: () => reports,
    /** Prices that another device changed too, oldest first. Also from before a restart. */
    questions: () => questions,

    enter(screen: object) {
      screens.add(screen);
    },
    /** Problems that it took and that aren't settled go back to the shell. */
    leave(screen: object) {
      screens.delete(screen);
      changed();
    },
    /** A screen that asks about them is there, until it calls what this returns. Without one, the shell reports them. */
    askPrices(): () => void {
      askers += 1;
      changed();
      return () => {
        askers -= 1;
        changed();
      };
    },
  };
}
