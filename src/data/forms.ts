// The ingredient form she has open, on this phone with every letter, so that a reload, a closed
// app or a killed browser loses nothing. It goes when she saves or closes the form, and at sign-out.
import type { Unit } from '../domain/types';
import { isUnit } from '../domain/units';
import { isObject } from './shape';
import { keptTwice, now } from './twice';

/** What she can fill in. Null is not filled in yet. */
export interface FormContent {
  name: string;
  price: number | null;
  amount: number | null;
  unit: Unit | null;
  note: string;
  checkedOn: string | null;
}

export interface KeptForm {
  /** Of the ingredient: one she has, or the one she is adding. */
  id: string;
  /** What it is called in messages. */
  name: string;
  /** See `Typed` in screens/Pantry/rules.ts. */
  typed: {
    mine: Partial<FormContent>; before: Partial<FormContent>;
    fromName: { name: string; amount: boolean; unit: boolean; seen?: boolean } | null; dotted: string;
  };
  /** She is adding several. */
  another: boolean;
  /** The cake whose recipe it was opened from. */
  recipe?: string;
  at: string;
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isAmount = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value));
const FITS: Record<keyof FormContent, (value: unknown) => boolean> = {
  name: isText, note: isText, price: isAmount, amount: isAmount,
  unit: (value) => value === null || isUnit(value),
  checkedOn: (value) => value === null || isText(value),
};
const isContent = (value: unknown) => isObject(value)
  && Object.entries(value).every(([key, part]) => part === undefined || (Object.hasOwn(FITS, key) && FITS[key as keyof FormContent](part)));

const isFromName = (value: unknown) => value === null
  || (isObject(value) && isText(value.name) && typeof value.amount === 'boolean' && typeof value.unit === 'boolean');

function isKeptForm(value: unknown): value is KeptForm {
  return isObject(value) && isText(value.id) && isText(value.name) && isText(value.at) && typeof value.another === 'boolean'
    && (value.recipe === undefined || isText(value.recipe))
    && isObject(value.typed) && isContent(value.typed.mine) && isContent(value.typed.before)
    && isFromName(value.typed.fromName) && isText(value.typed.dotted);
}

const place = keptTwice<KeptForm>('fofa-forms', 'forms', isKeptForm, ({ at }) => at);

/** What this tab knows of, by account and ingredient. Null: dropped here, whatever was read before. */
const known = new Map<string, KeptForm | null>();
const keyOf = (accountId: string, id: string) => `${accountId}/${id}`;
/** The ids that can't be read, as of the last look. */
let unread: string[] = [];

/** With every letter. It is safe from this moment on; false when this phone can't keep it. */
export async function keepForm(accountId: string, form: Omit<KeptForm, 'at'>): Promise<boolean> {
  const kept: KeptForm = { ...form, at: now() };
  known.set(keyOf(accountId, form.id), kept);
  const put = place.put(accountId, form.id, kept);
  return put.now || put.later;
}

/** At once, for a form that opens: only what was read or kept in this tab. */
export const knownForm = (accountId: string, id: string): KeptForm | undefined => known.get(keyOf(accountId, id)) ?? undefined;

/** Saved, or closed. */
export async function dropForm(accountId: string, id: string): Promise<void> {
  const form = known.get(keyOf(accountId, id));
  if (!form) return;
  known.set(keyOf(accountId, id), null);
  await place.drop(accountId, id, form.at);
}

/** Newest first. `damaged`: how many can't be read any more. */
export async function readForms(accountId: string): Promise<{ found: KeptForm[]; damaged: number }> {
  const { found, damaged } = await place.read(accountId);
  // What happened here while it was being read counts.
  for (const form of found) {
    if (!known.has(keyOf(accountId, form.id))) known.set(keyOf(accountId, form.id), form);
  }
  unread = damaged.map(({ id }) => id);
  return { found: found.flatMap(({ id }) => knownForm(accountId, id) ?? []), damaged: damaged.length };
}

/** She has heard about them. */
export function forgetDamaged(accountId: string): void {
  unread.forEach((id) => place.forget(accountId, id));
  unread = [];
}

/** For signing out. */
export async function clearForms(accountId: string): Promise<void> {
  known.clear();
  await place.clear(accountId);
}
