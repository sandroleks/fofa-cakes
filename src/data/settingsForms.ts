// What she is typing in Settings, on this phone with every digit, so that a reload, an update or a
// killed browser loses nothing. It goes when she saves or leaves it, and at sign-out.
import type { Settings } from '../domain/types';
import { isObject, isSettings } from './shape';
import { keptTwice, now } from './twice';

/** Her hourly rate, and the panel of her usual costs. */
export type SettingsForm = 'rate' | 'costs';

export interface KeptSettings {
  form: SettingsForm;
  /** Only what she changed. Null is a field without a number. */
  values: Partial<Record<keyof Settings, number | null>>;
  /** Her costs as she saw them when she began. */
  from: Settings;
  at: string;
}

const isKept = (value: unknown): value is KeptSettings => isObject(value) && (value.form === 'rate' || value.form === 'costs')
  && isObject(value.values) && Object.values(value.values).every((one) => one === null || (typeof one === 'number' && Number.isFinite(one)))
  && isSettings(value.from) && typeof value.at === 'string';
const place = keptTwice<KeptSettings>('fofa-settings-forms', 'forms', isKept, ({ at }) => at);

/** Whether it is what she has stored by now, from here or another device: then there is nothing to keep. */
export const isStored = ({ values }: Pick<KeptSettings, 'values'>, settings: Settings): boolean =>
  Object.entries(values).every(([name, value]) => value === settings[name as keyof Settings]);

/** Safe from the moment of the call. */
export function keepSettingsForm(accountId: string, kept: Omit<KeptSettings, 'at'>): void {
  void place.put(accountId, kept.form, { ...kept, at: now() }).later;
}

/** Saved, or given up. */
export const dropSettingsForm = (accountId: string, form: SettingsForm): Promise<void> => place.drop(accountId, form);

export const readSettingsForms = async (accountId: string): Promise<KeptSettings[]> => (await place.read(accountId)).found;

/** For signing out. */
export const clearSettingsForms = place.clear;
