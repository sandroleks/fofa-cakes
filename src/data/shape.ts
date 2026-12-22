// What is read back from this device was written by an earlier version of the
// app, or damaged. Check it before anything relies on it.
import type { Cake, Ingredient, Settings } from '../domain/types';
import type { Workspace } from './workspace';

type Kind = 'string' | 'number' | 'boolean' | 'string?' | 'number?';

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A `?` allows null. */
function has(value: unknown, fields: Record<string, Kind>): value is Record<string, unknown> {
  return isObject(value) && Object.entries(fields).every(([name, kind]) =>
    typeof value[name] === kind.replace('?', '') || (kind.endsWith('?') && value[name] === null));
}

export function isSettings(value: unknown): value is Settings {
  return has(value, {
    hourlyRate: 'number', box: 'number', energy: 'number', delivery: 'number', markup: 'number', menuTitle: 'string',
  });
}

export function isIngredient(value: unknown): value is Ingredient {
  return has(value, {
    id: 'string', name: 'string', price: 'number', amount: 'number?', unit: 'string', note: 'string',
    checkedOn: 'string?', deletedAt: 'string?',
  });
}

export function isCake(value: unknown): value is Cake {
  return has(value, {
    id: 'string', name: 'string', type: 'string', tinCm: 'number?', description: 'string', weightLabel: 'string',
    onMenu: 'boolean', box: 'number', energy: 'number', delivery: 'number', labourHours: 'number',
    markup: 'number', myPrice: 'number?', version: 'number',
  }) && Array.isArray(value.lines)
    && value.lines.every((line) => has(line, { ingredientId: 'string?', amount: 'number?', unit: 'string' }));
}

export function isWorkspace(value: unknown): value is Workspace {
  return isObject(value) && isSettings(value.settings)
    && Array.isArray(value.ingredients) && value.ingredients.every(isIngredient)
    && Array.isArray(value.cakes) && value.cakes.every(isCake);
}
