// What a screen hears about a change it made, and what the shell tells her about one that failed.
import { amountText, eur, numberText } from '../domain/format';
import type { Cake, Ingredient, Settings, ShownCake } from '../domain/types';
import { hersOf, isMenu, isPrice, type FieldChange } from './fields';
import { rowOf } from './layers';
import type { Entry } from './outbox';

/** `mine` is her version. Saving it again, or something made from it, also clears its draft. */
export type SaveProblem =
  | { kind: 'refused'; message: string; mine?: ShownCake }
  /** `theirs` is null when the cake was deleted elsewhere. Both can go to `keepMine`. */
  | { kind: 'changed-elsewhere'; mine: ShownCake; theirs: Cake | null };

export type SaveOutcome =
  /** An editor that stays open goes on with this cake: it can be saved again. */
  | { kind: 'saved'; cake?: ShownCake }
  /** There was no clear answer. It is kept, shown, and sent again. */
  | { kind: 'waiting'; cake?: ShownCake }
  | SaveProblem;

/** The text for a failed save. */
export function explain(problem: unknown): string {
  return refusedByServer(problem)
    ? 'Couldn’t save. Nothing was changed.'
    : 'Not saved yet. Check your connection and try again.';
}

/** A code means the database or API answered and said no. */
export const refusedByServer = (problem: unknown) =>
  typeof problem === 'object' && problem !== null && 'code' in problem && Boolean(problem.code);

export interface Report {
  /** The change it tells of. For `dismiss` and `insist`. */
  id: string;
  /**
   * What she did. Go by this and `about`, never by the text. `price`: only the price of a cake. `menu`: only
   * the switch, the weight or the description.
   */
  what: 'cake' | 'price' | 'menu' | 'ingredient' | 'settings' | 'remove' | 'restore' | 'unreadable';
  /** The id of the cake or ingredient. Not there for the settings, or when it can't be read. */
  about?: string;
  /** With `price`: the one that wasn't saved. Null is the suggested one. */
  price?: number | null;
  text: string;
  /** The cake whose unsaved version is kept as a draft. */
  draftOf?: string;
  /** This phone couldn't keep her version. */
  keepOpen: boolean;
  /** She can still choose hers over what the other device saved. */
  choice?: { mine: string; theirs: string };
}

/** One thing she can change, by name and as she reads it. */
type Field<T> = [label: string, text: (value: T) => string];

const short = (text: string, most = 40) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);
const quoted = (text: string) => (text.trim() ? `“${short(text.trim())}”` : 'empty');
const day = (date: string | null) => date?.split('-').reverse().join('/') ?? 'no date';

const INGREDIENT: Field<Ingredient>[] = [
  ['name', (item) => quoted(item.name)],
  ['price', (item) => eur(item.price)],
  ['package', (item) => (item.amount === null ? 'no amount' : amountText(item.amount, item.unit))],
  ['note', (item) => quoted(item.note)],
];
/** Changes along with the price, so it only counts when nothing else did. */
const CHECKED: Field<Ingredient> = ['check date', (item) => day(item.checkedOn)];

const SETTINGS: Field<Settings>[] = [
  ['hourly rate', (costs) => eur(costs.hourlyRate)],
  ['box', (costs) => eur(costs.box)],
  ['energy', (costs) => eur(costs.energy)],
  ['delivery', (costs) => eur(costs.delivery)],
  ['markup', (costs) => `${numberText(costs.markup)} %`],
  ['menu title', (costs) => quoted(costs.menuTitle)],
];

const MENU: Field<Cake>[] = [
  ['weight', (cake) => quoted(cake.weightLabel)],
  ['description', (cake) => quoted(cake.description)],
];

const differing = <T>(fields: Field<T>[], a: T, b: T) => fields.filter(([, text]) => text(a) !== text(b));

function ingredientDiff(a: Ingredient, b: Ingredient): Field<Ingredient>[] {
  const found = differing(INGREDIENT, a, b);
  return found.length > 0 ? found : differing([CHECKED], a, b);
}

/** "price 0,99 €, package 1 kg and 2 more": the message has to stay small. */
function listed<T>(fields: Field<T>[], value: T): string {
  const some = fields.slice(0, 2).map(([label, text]) => `${label} ${text(value)}`).join(', ');
  return fields.length > 2 ? `${some} and ${fields.length - 2} more` : some;
}

/** What she would lose. */
function yours<T>(fields: Field<T>[], mine: T): string {
  if (fields.length === 0) return '';
  return fields.length === 1 ? ` Yours was ${fields[0]![1](mine)}.` : ` Yours: ${listed(fields, mine)}.`;
}

/** Both sides. `of` is " of Flour", or nothing for her usual costs. */
function bothSides<T>(all: string, of: string, fields: Field<T>[], mine: T, theirs: T, from: T): string {
  const [only] = fields;
  if (only && fields.length === 1 && only[1](theirs) !== only[1](from)) {
    return `The ${only[0]}${of} is now ${only[1](theirs)}, changed on another device.${yours(fields, mine)}`;
  }
  const now = only ? ` Now: ${listed(fields, theirs)}. Yours: ${listed(fields, mine)}.` : '';
  return `${all} changed on another device.${now}`;
}

/** The switch, the weight and the description. */
function menuWording(name: string, change: FieldChange, failed: Entry['failed']): Pick<Report, 'text' | 'choice'> {
  const { cake, was } = change;
  const start: Cake = { ...cake, ...was };
  const texts = differing(MENU, cake, start);
  if (failed?.kind !== 'changed-elsewhere') {
    const [only] = texts;
    const text = !only ? `Couldn’t ${cake.onMenu ? `put ${name} on` : `take ${name} off`} the menu.`
      : `Couldn’t save the ${texts.length === 1 ? only[0] : 'text'} of ${name}.${yours(texts, cake)}`;
    return { text, choice: { mine: 'Try again', theirs: 'Leave it' } };
  }
  const theirs = failed.theirs as Cake | null;
  if (!theirs) {
    return {
      text: failed.byHer ? `You deleted ${name}. Your change to it isn’t saved.` : `${name} was deleted on another device.${yours(texts, cake)}`,
      choice: { mine: 'Bring it back', theirs: 'Leave it deleted' },
    };
  }
  const mine: Cake = { ...theirs, ...hersOf(change) };
  return {
    text: bothSides(`${name} was`, ` of ${name}`, differing(MENU, mine, theirs), mine, theirs, start),
    choice: { mine: 'Use mine', theirs: 'Keep theirs' },
  };
}

/** What to say about a change that failed, and what she can choose. */
function wording({ name, change, failed }: Entry): Pick<Report, 'text' | 'choice'> {
  const choice = { mine: 'Use mine', theirs: 'Keep theirs' };
  const elsewhere = failed?.kind === 'changed-elsewhere';
  switch (change.type) {
    case 'cake': return isMenu(change) ? menuWording(short(name), change, failed) : { text: `Couldn’t save your change to ${short(name)}.` };
    case 'ingredient': {
      const { item, from } = change;
      const known = short((from ?? item).name.trim());
      if (!elsewhere) {
        if (from) return { text: `Couldn’t save your change to ${known}.${yours(ingredientDiff(item, from), item)}` };
        const filled = INGREDIENT.filter(([label]) => label !== 'name' && (label !== 'note' || item.note.trim()));
        return { text: `Couldn’t add ${known}.${yours(filled, item)}` };
      }
      const theirs = (failed.theirs ?? item) as Ingredient;
      const start = from ?? item;
      if (theirs.deletedAt !== null) {
        return {
          text: `${known} was deleted on another device.${yours(ingredientDiff(item, start), item)}`,
          choice: { mine: 'Bring it back', theirs: 'Leave it deleted' },
        };
      }
      return { text: bothSides(`${known} was`, ` of ${known}`, ingredientDiff(item, theirs), item, theirs, start), choice };
    }
    case 'settings': {
      const { settings, from } = change;
      if (elsewhere) {
        const theirs = failed.theirs as Settings;
        return {
          text: bothSides('Your usual costs were', '', differing(SETTINGS, settings, theirs), settings, theirs, from), choice,
        };
      }
      const fields = differing(SETTINGS, settings, from);
      const what = fields.length === 1 ? `the ${fields[0]![0]}` : 'your usual costs';
      return { text: `Couldn’t save your change to ${what}.${yours(fields, settings)}` };
    }
    case 'remove':
      if (!elsewhere) return { text: `Couldn’t delete ${short(name)}.` };
      return {
        text: `${short(name)} was changed on another device, so it wasn’t deleted.`,
        choice: { mine: 'Delete it', theirs: 'Keep it' },
      };
    case 'restore': return { text: `Couldn’t bring back ${short(name)}.` };
  }
}

export function reportOf(entry: Entry): Report {
  const { id, change, failed } = entry;
  const about = change.type === 'settings' ? undefined : rowOf(change).split('/')[1];
  const what: Report['what'] = isPrice(change) ? 'price' : isMenu(change) ? 'menu' : change.type;
  const report = { id, what, ...(about && { about }), ...(isPrice(change) && { price: change.cake.myPrice }), ...wording(entry), keepOpen: change.type === 'cake' && !isMenu(change) && !failed?.draft };
  return change.type === 'cake' && failed?.draft ? { ...report, draftOf: change.cake.id } : report;
}

/** For an entry that can't be read any more. */
export function brokenReport(id: string, name: string | undefined, draftOf?: string): Report {
  const text = name ? `Couldn’t save your change to ${short(name)}.` : 'Couldn’t save a change you made.';
  return { id, what: 'unreadable', about: draftOf, text, draftOf, keepOpen: false };
}
