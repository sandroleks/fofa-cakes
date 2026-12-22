import { memo, type ReactElement } from 'react';
import { ingredientDrawing, ingredientTint } from '../drawings/choose';
import { INGREDIENTS } from '../drawings/ingredients';
import styles from './Picture.module.css';

/** Each drawing is made once, and shared by every ingredient that has it. */
const made = new Map<string, ReactElement>();
function drawingOf(ingredient: { name: string }): ReactElement {
  const name = ingredientDrawing(ingredient);
  const drawing = made.get(name) ?? INGREDIENTS[name]();
  made.set(name, drawing);
  return drawing;
}

/** The drawing of an ingredient, chosen from its name, on its tint. Decoration only. */
export function IngredientTile({ ingredient, size = 44, className }: { ingredient: { name: string }; size?: number; className?: string }) {
  return <Tile name={ingredient.name} size={size} className={className} />;
}

const Tile = memo(({ name, size, className }: { name: string; size: number; className?: string }) => (
  <span
    className={[styles.tile, className].filter(Boolean).join(' ')}
    style={{ width: size, height: size, borderRadius: Math.round(size * 0.32), background: ingredientTint({ name }) }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 96 96" width={Math.round(size * 0.88)}>{drawingOf({ name })}</svg>
  </span>
));
