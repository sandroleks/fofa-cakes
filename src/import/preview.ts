import { costCake, type CakeCost } from '../domain/cost';
import type { Ingredient } from '../domain/types';
import type { ImportData } from './legacy';

export interface ExpectedCake {
  legacyId: string;
  name: string;
  cost: CakeCost;
}

/** What every cake should cost once it has been moved. */
export function expectedCosts(data: ImportData): ExpectedCake[] {
  const byId = new Map<string, Ingredient>(
    data.ingredients.map((item) => [item.legacyId, { ...item, id: item.legacyId, deletedAt: null }]),
  );
  return data.cakes.map((cake) => ({
    legacyId: cake.legacyId,
    name: cake.name,
    cost: costCake(
      {
        ...cake,
        lines: cake.lines.map(({ ingredientLegacyId, ...line }) => ({ ...line, ingredientId: ingredientLegacyId })),
      },
      (id) => byId.get(id),
      data.settings,
    ),
  }));
}
