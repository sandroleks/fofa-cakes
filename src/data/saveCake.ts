import type { SupabaseClient } from '@supabase/supabase-js';
import type { Cake } from '../domain/types';

/** Someone saved this cake elsewhere after it was loaded here. */
export class CakeChangedError extends Error {
  override name = 'CakeChangedError';
}

/** Saves the cake and its recipe together. Returns the new version. */
export async function saveCake(client: SupabaseClient, cake: Cake, signal?: AbortSignal): Promise<number> {
  const request = client.rpc('save_cake', {
    p_cake: {
      id: cake.id, name: cake.name, type: cake.type, tin_cm: cake.tinCm,
      description: cake.description, weight_label: cake.weightLabel, on_menu: cake.onMenu,
      box: cake.box, energy: cake.energy, delivery: cake.delivery,
      labour_hours: cake.labourHours, markup: cake.markup, my_price: cake.myPrice,
      lines: cake.lines.map((line) => ({
        ingredient_id: line.ingredientId, amount: line.amount, unit: line.unit,
      })),
    },
    p_expected_version: cake.version === 0 ? null : cake.version,
  });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error?.message === 'cake_changed') throw new CakeChangedError();
  if (error) throw error;
  return data as number;
}
