// The weight and description she is typing on the menu, on this phone with every letter, so that
// a reload or a killed browser loses nothing. It goes when she saves or closes the panel, and at
// sign-out.
import type { ShownCake } from '../domain/types';
import { isCake, isObject } from './shape';
import { keptTwice, now } from './twice';

export interface KeptText {
  /** As it was when she began, so that a change made elsewhere since then is noticed. */
  cake: ShownCake;
  weightLabel: string;
  description: string;
  at: string;
}

const isKept = (value: unknown): value is KeptText => isObject(value) && isCake(value.cake)
  && typeof value.weightLabel === 'string' && typeof value.description === 'string' && typeof value.at === 'string';
const place = keptTwice<KeptText>('fofa-menu-text', 'texts', isKept, ({ at }) => at);

/** Safe from the moment of the call. */
export function keepMenuText(accountId: string, text: Omit<KeptText, 'at'>): void {
  void place.put(accountId, text.cake.id, { ...text, at: now() }).later;
}

/** Saved, or given up. */
export const dropMenuText = (accountId: string, id: string): Promise<void> => place.drop(accountId, id);

/** Newest first. */
export const readMenuTexts = async (accountId: string): Promise<KeptText[]> => (await place.read(accountId)).found;

/** For signing out. */
export const clearMenuTexts = place.clear;
