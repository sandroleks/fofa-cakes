// The ingredient form she has open, on this phone with every letter, so that a reload or a closed
// app loses nothing. It goes when she saves or closes the form, and at sign-out.
//
// A screen that shows the form calls `useReopened`, and gives the form its `recipe`.
import { useEffect } from 'react';
import { isObject } from '../../data/shape';
import { shelf } from '../../data/shelf';
import { useAccount, useWorkspace } from '../../data/store';
import { isUnit } from '../../domain/units';
import type { Ingredient } from '../../domain/types';
import { useToast } from '../../ui/Toast';
import { readUnfinished } from '../EditCake/useDraft';
import { KEYS, type Content, type Typed } from './rules';

export interface Unfinished {
  /** Of the ingredient: one she has, or the one she is adding. */
  id: string;
  /** What it is called in messages. */
  name: string;
  typed: Typed;
  /** She is adding several. */
  another: boolean;
  /** The cake whose recipe it was opened from. */
  recipe?: string;
  at: string;
}

const place = (accountId: string) => shelf(`fofa-ingredient/${accountId}/`);

export function keepUnfinished(accountId: string, form: Omit<Unfinished, 'at'>): void {
  place(accountId).put(form.id, { ...form, at: new Date().toISOString() });
}

export const dropUnfinished = (accountId: string, id: string): void => place(accountId).drop(id);

/** Newest first. What can't be read is left out. */
export const unfinished = (accountId: string): Unfinished[] =>
  place(accountId).all().flatMap(({ id, value }) => read(id, value) ?? []).sort((a, b) => b.at.localeCompare(a.at));

export const unfinishedOf = (accountId: string, id: string): Unfinished | undefined =>
  read(id, place(accountId).get(id)) ?? undefined;

/**
 * Once, when a screen appears: the form that was open there when the app went away, for `open`.
 * `recipe`: the cake she edits there. `open` shows an IngredientForm with this `start` (it finds
 * what she typed by the id) and the same `another`.
 */
export function useReopened(recipe: string | undefined, open: (start: Partial<Ingredient>, another: boolean) => void): void {
  const { account } = useAccount();
  const { ingredient } = useWorkspace();
  const toast = useToast();
  useEffect(() => {
    let gone = false;
    const show = (kept: Unfinished | undefined) => {
      if (gone || !kept) return;
      open({ id: kept.id }, kept.another);
      toast({ text: `You were ${ingredient(kept.id) ? 'changing' : 'adding'} ${kept.name}.` });
    };
    const kept = unfinished(account.id);
    if (recipe !== undefined) show(kept.find((form) => form.recipe === recipe));
    // The pantry has all others, and those whose recipe is gone. The rest wait for their recipe.
    else if (kept.length > 0) {
      void readUnfinished(account.id).then((drafts) =>
        show(kept.find((form) => !drafts.some(({ cake }) => cake.id === form.recipe))));
    }
    return () => { gone = true; };
  }, []);
}

/** For signing out: what it would lose, by name. */
export const unfinishedNames = (accountId: string): string[] => unfinished(accountId).map(({ name }) => name);

export const dropAllUnfinished = (accountId: string): void => place(accountId).clear();

function read(id: string, value: unknown): Unfinished | null {
  if (!isObject(value) || !isObject(value.typed) || typeof value.at !== 'string' || typeof value.name !== 'string') return null;
  const { typed, recipe } = value;
  return {
    id, at: value.at, name: value.name, another: value.another === true, recipe: typeof recipe === 'string' ? recipe : undefined,
    typed: {
      mine: contentOf(typed.mine), before: contentOf(typed.before),
      // Text that wasn't a number isn't kept, so its field is empty now.
      wrong: {},
      fromName: typed.fromName === true, dotted: typeof typed.dotted === 'string' ? typed.dotted : '',
    },
  };
}

const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isText = (value: unknown) => typeof value === 'string';
const FITS: Record<keyof Content, (value: unknown) => boolean> = {
  name: isText, note: isText, unit: isUnit,
  price: (value) => value === null || isNumber(value),
  amount: (value) => value === null || isNumber(value),
  checkedOn: (value) => value === null || isText(value),
};

function contentOf(value: unknown): Partial<Content> {
  if (!isObject(value)) return {};
  return Object.fromEntries(KEYS.filter((key) => key in value && FITS[key](value[key])).map((key) => [key, value[key]]));
}
