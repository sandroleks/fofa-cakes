import { memo } from 'react';
import { ingredientDrawing } from '../../drawings/choose';
import { INGREDIENTS } from '../../drawings/ingredients';

/** The drawing of an ingredient without its tint, as wide as its place. Decoration only. */
export const IngredientPicture = memo(({ name }: { name: string }) => (
  <svg viewBox="0 0 96 96" aria-hidden="true">{INGREDIENTS[ingredientDrawing({ name })]()}</svg>
));
