import type { LineProblem } from '../domain/cost';

/** What an incomplete cake says instead of its price. */
export const MISSING: Record<LineProblem, string> = {
  'no-amount': 'Needs an amount',
  'no-ingredient': 'Needs an ingredient',
  'no-price': 'Needs a package amount in the pantry',
  unit: 'Needs its units checked',
};
