// Who tells her about a change that failed: the screen that took the problem, the
// screen that asks about prices or the menu, or else the shell. It reads the saver's queue and
// never changes it.
import { questionOf, type MenuQuestion } from './conflicts';
import { isMenu } from './fields';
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
  question?: MenuQuestion;
}

export type Problems = ReturnType<typeof createProblems>;
/** What a question is about. */
export type Topic = 'price' | 'menu';
const topicOf = ({ change }: Entry): Topic => (isMenu(change) ? 'menu' : 'price');

/** `changed`: there may be something else to say now. */
export function createProblems(changed: () => void) {
  const told = new WeakMap<Entry, Told>();
  /** The screens that are there, of those that take problems. */
  const screens = new Set<object>();
  /** How many screens ask her about each. */
  const askers = { price: 0, menu: 0 };
  let reports: readonly Report[] = [];
  const questions: Record<Topic, readonly MenuQuestion[]> = { price: [], menu: [] };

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
      const question = questionOf(entry);
      // A question about the menu is asked by whoever asks those, also after a restart.
      const takes = question && isMenu(entry.change) ? undefined : taker;
      told.set(entry, { by: take(takes, problem) && kept ? taker!.screen : undefined, question });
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
      reports = [...broken, ...failed.filter(({ entry, by, question }) =>
        !(by && screens.has(by)) && !(question && askers[topicOf(entry)] > 0)).map(({ entry }) => reportOf(entry))];
      for (const topic of ['price', 'menu'] as const) {
        const open = failed.filter(({ entry }) => topicOf(entry) === topic).flatMap(({ question }) => question ?? []);
        const before = questions[topic];
        if (open.length !== before.length || open.some((one, index) => one !== before[index])) questions[topic] = open;
      }
    },
    /** What the shell tells her: failures that no screen took. */
    reports: () => reports,
    /** What another device changed too, oldest first. Also from before a restart. */
    questions: (topic: Topic) => questions[topic],

    enter(screen: object) {
      screens.add(screen);
    },
    /** Problems that it took and that aren't settled go back to the shell. */
    leave(screen: object) {
      screens.delete(screen);
      changed();
    },
    /** A screen that asks about them is there, until it calls what this returns. Without one, the shell reports them. */
    ask(topic: Topic): () => void {
      askers[topic] += 1;
      changed();
      return () => {
        askers[topic] -= 1;
        changed();
      };
    },
  };
}
