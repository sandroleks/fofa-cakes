// What she can change, and how a change looks on top of the workspace.
// Nothing here knows about React, storage or the network.
import { bareCake, type Cake, type Ingredient, type Settings, type ShownCake } from '../domain/types';
import { asStored } from '../domain/versions';
import type { Result } from './changes';
import type { Fields } from './fields';
import type { Workspace } from './workspace';

export type Kind = 'cakes' | 'ingredients';

/** `from` is what she saw before. A change that had to wait is only written over that. */
export type Change =
  /**
   * `replaces`: a failed change that this one contains, when `after` doesn't name it.
   * `was`: only these fields are hers, and this is what she saw there before (fields.ts).
   * `merged`: it has been put on another cake than the one she saw, such as the other
   * device's newer one.
   */
  | { type: 'cake'; cake: ShownCake; replaces?: string; was?: Fields; merged?: boolean }
  /** `from` is null for a new one. */
  | ({ type: 'ingredient'; item: Ingredient; from: Ingredient | null } & Compared)
  | ({ type: 'settings'; settings: Settings; from: Settings } & Compared)
  | { type: 'remove'; kind: Kind; id: string; from: ShownCake | Ingredient | null }
  /**
   * `cake` and `index` are how it was before she deleted it, so that Undo shows it
   * at once. `over`: she saves her own version next, whatever comes back.
   */
  | { type: 'restore'; kind: Kind; id: string; cake?: ShownCake; index?: number; over?: boolean };

/** How a change to an ingredient or her usual costs is compared, part by part (rows.ts). */
interface Compared {
  /** It only ever goes over `from`, also the first time. */
  compares?: boolean;
  /** What she changed herself, with her values. The rest only came along. */
  touched?: Record<string, unknown>;
  /** The parts in which it differs from what was stored, as far as this phone knew. */
  news?: string[];
}

/** Which row a change is about. */
export function rowOf(change: Change): string {
  switch (change.type) {
    case 'cake': return `cakes/${change.cake.id}`;
    case 'ingredient': return `ingredients/${change.item.id}`;
    case 'settings': return 'settings';
    default: return `${change.kind}/${change.id}`;
  }
}

/** Replaces the cake with the same id, or adds it at `index` (the end by default). */
function putCake(workspace: Workspace, cake: ShownCake, index = workspace.cakes.length): Workspace {
  const cakes = [...workspace.cakes];
  const found = cakes.findIndex((item) => item.id === cake.id);
  if (found === -1) cakes.splice(index, 0, cake);
  else cakes[found] = cake;
  return { ...workspace, cakes };
}

function dropCake(workspace: Workspace, id: string): Workspace {
  return { ...workspace, cakes: workspace.cakes.filter((cake) => cake.id !== id) };
}

/** A new one goes where its name puts it. */
function putIngredient(workspace: Workspace, item: Ingredient): Workspace {
  const old = workspace.ingredients.find((other) => other.id === item.id);
  if (old) {
    const next = { ...item, legacyId: old.legacyId };
    return { ...workspace, ingredients: workspace.ingredients.map((other) => (other === old ? next : other)) };
  }
  const ingredients = [...workspace.ingredients];
  const after = ingredients.findIndex((other) => other.name.localeCompare(item.name) > 0);
  ingredients.splice(after === -1 ? ingredients.length : after, 0, item);
  return { ...workspace, ingredients };
}

function markIngredient(workspace: Workspace, id: string, deletedAt: string | null): Workspace {
  return {
    ...workspace,
    ingredients: workspace.ingredients.map((item) => (item.id === id ? { ...item, deletedAt } : item)),
  };
}

/** The workspace with a change on top. `finish` sets the version and the mark of its cake. */
export function lay(
  workspace: Workspace, change: Change, at: string, finish: (cake: ShownCake) => ShownCake,
): Workspace {
  switch (change.type) {
    case 'cake': return putCake(workspace, finish(change.cake));
    case 'ingredient': {
      // As the database will store it.
      const { item } = change;
      return putIngredient(workspace, { ...item, name: item.name.trim(), note: item.note.trim(), deletedAt: null });
    }
    case 'settings': return { ...workspace, settings: change.settings };
    case 'remove':
      return change.kind === 'cakes' ? dropCake(workspace, change.id) : markIngredient(workspace, change.id, at);
    case 'restore':
      if (change.kind === 'ingredients') return markIngredient(workspace, change.id, null);
      return change.cake ? putCake(workspace, finish(change.cake), change.index) : workspace;
  }
}

/** The confirmed workspace, once the database has answered a change. */
export function confirm(workspace: Workspace, change: Change, at: string, result: Result): Workspace {
  if (result.kind === 'saved') {
    if (change.type === 'restore' && change.kind === 'cakes') {
      // Without the cake that came back, the next refresh brings it.
      return result.cake ? putCake(workspace, result.cake, change.index) : workspace;
    }
    const version = result.version ?? 0;
    // Another tab may have saved it long ago: what was stored since stays.
    if (change.type === 'cake' && workspace.cakes.some((cake) => cake.id === change.cake.id && cake.version > version)) {
      return workspace;
    }
    return lay(workspace, change, at, (cake) => asStored(cake, version));
  }
  const { theirs } = result;
  if (change.type === 'settings') return { ...workspace, settings: theirs as Settings };
  if (rowOf(change).startsWith('ingredients/')) {
    return theirs ? putIngredient(workspace, theirs as Ingredient) : workspace;
  }
  return theirs ? putCake(workspace, theirs as Cake) : dropCake(workspace, rowOf(change).slice('cakes/'.length));
}
