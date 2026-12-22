// The cake as she edits it. Every change is on the phone in the moment she makes it, and with it
// the stored cake she began with, so that nobody else is blamed for what she did herself.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../../data/store';
import { sameCake } from '../../domain/recipe';
import { bareCake, type Cake, type ShownCake } from '../../domain/types';
import { recipeOf, type Recipe } from './editing';
import { useDraft } from './useDraft';

/** What the editor opens with. */
export interface Start {
  cake: ShownCake;
  /** What to compare with: the stored cake, or an empty new one. */
  base: Cake;
  /** The stored cake it was made from. Not known for a draft of an earlier Fofa. */
  began?: Cake;
  /** The draft it goes on from, by its name in drafts.ts. */
  source: string;
  /** It holds changes of hers that aren't saved. */
  unsaved: boolean;
  /** The change of hers it was made from, when that one failed. */
  failed?: string;
}

export function useRecipe(start: Start) {
  const { cakes } = useWorkspace();
  const draft = useDraft();
  const { source } = start;
  const [edited, setEdited] = useState<Recipe | null>(() => (start.unsaved ? recipeOf(start.cake) : null));
  const [base, setBase] = useState(start.base);
  const began = useRef(start.began);

  const id = edited?.cake.id ?? start.cake.id;
  const stored = cakes.find((cake) => cake.id === id);
  /** Until she changes something the page follows what is stored, also when another device changes it. */
  const [followed, setFollowed] = useState<ShownCake>(stored ?? start.cake);
  if (stored && stored !== followed) setFollowed(stored);
  const untouched = useMemo(() => recipeOf(followed), [followed]);
  const recipe = edited ?? untouched;

  /** The newest version, also for what comes later than this drawing. */
  const latest = useRef(recipe);
  useLayoutEffect(() => { latest.current = recipe; });

  const keep = useCallback(() => draft.keep(latest.current.cake, source, began.current), [draft, source]);
  const replace = (next: Recipe) => {
    latest.current = next;
    setEdited(next);
  };

  // What she took back with Undo is a draft again.
  useEffect(() => { if (start.unsaved) keep(); }, []);

  return {
    recipe,
    stored,
    latest,
    /** She has changed something that isn't saved. */
    dirty: edited !== null && !sameCake(recipe.cake, base),
    /** False when this phone can't keep her changes. */
    kept: draft.kept,
    began,
    /** Every change of hers goes through here. */
    change(make: (now: Recipe) => Recipe) {
      const next = make(latest.current);
      if (next === latest.current) return;
      if (edited === null) {
        setBase(latest.current.cake);
        began.current = latest.current.cake.version === 0 ? undefined : bareCake(latest.current.cake);
      }
      replace(next);
      keep();
    },
    /**
     * Later saves go on from this one. Her fields stay as they are. `saved`: what is stored
     * now, so that is what she goes on from.
     */
    goOnFrom({ version, after }: ShownCake, saved?: Cake) {
      const { after: _old, ...rest } = latest.current.cake;
      replace({ ...latest.current, cake: { ...rest, version, ...(after !== undefined && { after }) } });
      if (saved) {
        began.current = { ...bareCake(saved), version };
        setBase(saved);
      }
    },
    /** The same recipe on another cake: with what other screens changed, or as a new one. */
    putOn(cake: ShownCake) {
      replace({ ...latest.current, cake });
    },
    keep,
    /** Nothing of this version is needed any more. */
    drop: (cake: ShownCake) => void draft.drop(cake, source),
  };
}

export type Editing = ReturnType<typeof useRecipe>;
