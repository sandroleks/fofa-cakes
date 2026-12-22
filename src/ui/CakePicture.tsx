import { memo, type CSSProperties, type ReactElement } from 'react';
import { CAKES } from '../drawings/cakes';
import { cakeDrawing, cakeTint } from '../drawings/choose';
import type { CakeType } from '../domain/types';
import styles from './Picture.module.css';

interface CakeLike { name: string; type: CakeType }

/** Each drawing is made once, and shared by every cake that has it. */
const made = new Map<string, ReactElement>();
function drawingOf(cake: CakeLike): ReactElement {
  const name = cakeDrawing(cake);
  const drawing = made.get(name) ?? CAKES[name]();
  made.set(name, drawing);
  return drawing;
}

/**
 * The drawing of a cake, chosen from its name and type. Decoration only: the text beside it says
 * what matters. It is `size` pixels wide and four fifths as high; a class can set another width.
 * It gets the whole cake, so that her own photo can take the drawing's place here.
 */
export const CakePicture = memo(({ cake, size, className }: { cake: CakeLike; size: number; className?: string }) => (
  <svg className={[styles.cake, className].filter(Boolean).join(' ')} viewBox="0 0 200 160" width={size} aria-hidden="true">
    {drawingOf(cake)}
  </svg>
));

/** The drawing on its tint, as a rounded square. */
export const CakeTile = memo(({ cake, size = 92, className }: { cake: CakeLike; size?: number; className?: string }) => {
  const style: CSSProperties = { width: size, height: size, borderRadius: Math.round(size * 0.175), background: cakeTint(cake) };
  return (
    <span className={[styles.tile, className].filter(Boolean).join(' ')} style={style} aria-hidden="true">
      <CakePicture cake={cake} size={Math.round(size * 0.96)} />
    </span>
  );
});
