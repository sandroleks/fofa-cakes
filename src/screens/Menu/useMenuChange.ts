// What she changes on the menu: the switch, the weight and the description. Each is stored
// with its cake, which another device may have changed since, and of which there may be an
// unfinished recipe on this phone.
//
// - Only what she changed here is hers. On another device's newer cake it is put without a
//   question, unless that device changed the very same text.
// - An unfinished recipe gets it too. It holds the whole cake, so saving it later would
//   otherwise bring the old text back.
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { draftsFor, keepDraft } from '../../data/drafts';
import { useAccount, useSave, useWorkspace, type SaveOutcome, type SaveProblem } from '../../data/store';
import { sameCake } from '../../domain/recipe';
import { bareCake, type Cake, type ShownCake } from '../../domain/types';
import { useToast } from '../../ui/Toast';

export type MenuFields = Partial<Pick<Cake, 'onMenu' | 'weightLabel' | 'description'>>;
export type MenuText = Pick<Cake, 'weightLabel' | 'description'>;
type Key = keyof MenuFields;

const keysOf = (fields: MenuFields) => Object.keys(fields) as Key[];
const only = (fields: MenuFields, which: (key: Key) => boolean): MenuFields =>
  Object.fromEntries(keysOf(fields).filter(which).map((key) => [key, fields[key]]));
const isText = (fields: MenuFields) => fields.weightLabel !== undefined || fields.description !== undefined;

/** The same text was changed on another device: which one is right? */
export interface Clash {
  theirs: ShownCake;
  /** All she changed. */
  fields: MenuFields;
  /** What both changed. */
  both: Key[];
  /** Her version that wasn't saved, if it got that far. */
  failed?: ShownCake;
}

/** Her changes to one cake that build on each other, up to the newest. */
interface Line {
  /** The cake before the first of them. */
  from: Cake;
  /** All of them together. */
  fields: MenuFields;
  /** The cake as it was sent last. */
  sent: ShownCake;
  /** The versions of the cake that differ from the newest one only by what she changed here. */
  versions: Set<string>;
}
/** Null: it wasn't saved, and she is told or asked. */
type Arrived = 'saved' | 'waiting' | null;
const versionOf = ({ version, after }: ShownCake) => `${version}/${after ?? ''}`;

export function useMenuChange() {
  const { account } = useAccount();
  const { cakes } = useWorkspace();
  const save = useSave();
  const toast = useToast();
  const [clash, setClash] = useState<Clash | null>(null);
  /** Texts that the database refused, by the id of the cake, for the form to begin with. */
  const [refused, setRefused] = useState<ReadonlyMap<string, ShownCake>>(new Map());
  const latest = useRef(cakes);
  useLayoutEffect(() => { latest.current = cakes; });
  const lines = useRef(new Map<string, Line>());
  /** One after the other: each starts from what the one before has written. */
  const carrying = useRef(Promise.resolve());

  const forgetRefused = (id: string) => setRefused((now) => (now.has(id) ? new Map([...now].filter(([other]) => other !== id)) : now));

  const follow = useCallback(async (line: Line, outcome: Promise<SaveOutcome>): Promise<Arrived> => {
    const result = await outcome;
    if ((result.kind !== 'saved' && result.kind !== 'waiting') || !result.cake) return null;
    const now = result.cake;
    carrying.current = carrying.current.then(() => carry(account.id, now, line)).catch(() => {});
    return result.kind;
  }, [account.id]);

  /** Puts `fields` on `theirs`, the newer cake of another device. */
  const putOn = useCallback((theirs: Cake, fields: MenuFields, failed: ShownCake) => {
    const sent: ShownCake = { ...theirs, ...fields };
    const line: Line = { from: theirs, fields, sent, versions: new Set([versionOf(theirs)]) };
    lines.current.set(theirs.id, line);
    void follow(line, save.keepMine({ ...sent, after: failed.after }, theirs, { onProblem: (problem) => onProblem.current(line, problem) }));
  }, [save, follow]);

  const onProblem = useRef<(line: Line, problem: SaveProblem) => void>(() => {});
  useLayoutEffect(() => {
    onProblem.current = (line, problem) => {
      // A newer change of hers contains this one, and speaks for both.
      if (lines.current.get(line.from.id) !== line || !problem.mine) return;
      const { mine } = problem;
      const { name } = line.from;
      lines.current.delete(line.from.id);
      if (problem.kind === 'refused') {
        if (isText(line.fields)) {
          setRefused((now) => new Map(now).set(mine.id, mine));
          toast({ text: `Couldn’t save the text of ${name}. Open it to try again.`, tone: 'problem' });
        } else {
          void save.giveUp(mine);
          toast({ text: `Couldn’t change ${name}. Try again.`, tone: 'problem' });
        }
        return;
      }
      const { theirs } = problem;
      if (!theirs) {
        void save.giveUp(mine);
        toast({ text: `${name} was deleted on another device.`, tone: 'problem' });
        return;
      }
      const both = clashing(line.fields, line.from, theirs);
      if (both.length > 0) setClash({ theirs, fields: line.fields, both, failed: mine });
      else putOn(theirs, line.fields, mine);
    };
  });

  /** `seen`: the texts as they were when she opened them. Without it, as they are now. */
  const change = useCallback((id: string, fields: MenuFields, seen?: MenuText): Promise<Arrived> => {
    const cake = latest.current.find((item) => item.id === id);
    if (!cake) return Promise.resolve(null);
    const both = seen ? clashing(fields, seen, cake) : [];
    if (both.length > 0) {
      setClash({ theirs: cake, fields, both });
      return Promise.resolve(null);
    }
    const before = lines.current.get(id);
    // Only while they are on their way: what has arrived is where the next one starts.
    const goesOn = before && cake.after !== undefined && sameCake(before.sent, cake) ? before : undefined;
    const failed = refused.get(id);
    const sent: ShownCake = { ...cake, ...fields };
    // Made from the one that was refused, so that its message goes when this one is saved.
    if (failed && cake.after === undefined) sent.after = failed.after;
    const line: Line = {
      from: goesOn?.from ?? cake, fields: { ...goesOn?.fields, ...fields }, sent,
      versions: (goesOn?.versions ?? new Set()).add(versionOf(cake)),
    };
    lines.current.set(id, line);
    if (isText(fields)) forgetRefused(id);
    // Something else of hers is still on its way under this one: then the shell tells her about
    // both, and the editor has the whole version.
    const mixed = !goesOn && cake.after !== undefined;
    return follow(line, save.cake(sent, mixed ? undefined : { onProblem: (problem) => onProblem.current(line, problem) }));
  }, [save, follow, refused]);

  /** Her answer. */
  const answer = (mine: boolean) => {
    if (!clash) return;
    const { theirs, both, failed } = clash;
    setClash(null);
    const fields = mine ? clash.fields : only(clash.fields, (key) => !both.includes(key));
    if (failed && keysOf(fields).length > 0) putOn(theirs, fields, failed);
    else if (failed) void save.giveUp(failed);
    else if (keysOf(fields).length > 0) void change(theirs.id, fields);
  };

  /** She keeps the stored text after all. */
  const giveUp = (id: string) => {
    const mine = refused.get(id);
    if (!mine) return;
    forgetRefused(id);
    void save.giveUp(mine);
  };

  return { change, clash, answer, refused, giveUp };
}

/** What she changed and another device changed too, to something else. */
function clashing(fields: MenuFields, from: MenuFields, theirs: Cake): Key[] {
  return keysOf(fields).filter((key) => theirs[key] !== from[key] && theirs[key] !== fields[key]);
}

/** Into her unfinished recipe of this cake, if there is one. */
async function carry(accountId: string, now: ShownCake, line: Line): Promise<void> {
  const { versions } = line;
  const drafts = await draftsFor(accountId, now.id);
  // The editor writes its own from the moment it is open.
  if (window.location.pathname === `/cakes/${now.id}/edit`) return;
  for (const { cake, base, source, changedAt } of drafts) {
    if (source !== 'edit') continue;
    const next: ShownCake = { ...cake, ...line.fields };
    // Begun from this very cake: it goes on from the new version. From an older one, the
    // editor still has to ask what to do with the rest.
    const goesOn = versions.has(versionOf(cake));
    if (goesOn) {
      next.version = now.version;
      delete next.after;
      if (now.after !== undefined) next.after = now.after;
    }
    await keepDraft(accountId, next, source, changedAt, goesOn && base ? bareCake(now) : base);
  }
  versions.add(versionOf(now));
}
