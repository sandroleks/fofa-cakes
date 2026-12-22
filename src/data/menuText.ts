// The weight and description she is typing on the menu, on this phone with every letter, so that
// a reload or a killed browser loses nothing. It goes when she saves or closes the panel, and at
// sign-out.
import { isObject } from './shape';
import { keptTwice, now } from './twice';

export interface KeptText {
  /** Of the cake. */
  id: string;
  /** What it is called in messages. */
  name: string;
  weightLabel: string;
  description: string;
  at: string;
}

const isKept = (value: unknown): value is KeptText => isObject(value)
  && (['id', 'name', 'weightLabel', 'description', 'at'] as const).every((key) => typeof value[key] === 'string');
const place = keptTwice<KeptText>('fofa-menu-text', 'texts', isKept, ({ at }) => at);

/** Safe from the moment of the call. */
export function keepMenuText(accountId: string, text: Omit<KeptText, 'at'>): void {
  void place.put(accountId, text.id, { ...text, at: now() }).later;
}

/** Saved, or given up. */
export const dropMenuText = (accountId: string, id: string): Promise<void> => place.drop(accountId, id);

/** Newest first. */
export const readMenuTexts = async (accountId: string): Promise<KeptText[]> => (await place.read(accountId)).found;

/** For signing out. */
export const clearMenuTexts = place.clear;
