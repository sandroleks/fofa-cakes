// What fits on a poster. It writes the weight and the price on one line and cuts what is too
// long at the end, which would be the price. So the weight is made to fit before it is drawn.
import { createCanvas, graphemes, loadFonts, truncate, wrap } from '../../artwork/canvas';
import type { PosterItem } from '../../artwork/poster';

/** As poster.ts draws them. Every letter of this font is equally wide. */
const WIDTH = 760;
const BETWEEN = '  ·  ';
const META = '600 26px "IBM Plex Mono",Menlo,monospace';
const DESCRIPTION = '400 18px "IBM Plex Mono",Menlo,monospace';
const LETTERS = 70;
/** Where the first heading stands, as parts of the width and the height. */
export const TEXT_AT = [160 / 1080, 455 / 1920] as const;

/** Beside a price up to 9999,99 €. */
export const MOST_WEIGHT = 34;
/** Two lines. */
export const MOST_DESCRIPTION = 2 * LETTERS;

/**
 * How much of a description's room is used. What a long word leaves empty at the end of the first
 * line counts too: up to MOST_DESCRIPTION it is all on the poster.
 */
export function usedRoom(description: string): number {
  const words = description.split(/\s+/).filter(Boolean).map((word) => graphemes(word).length);
  let [lines, line] = [0, 0];
  for (const word of words) {
    if (line > 0 && line + 1 + word > LETTERS) [lines, line] = [lines + 1, word];
    else line += (line > 0 ? 1 : 0) + word;
  }
  return lines * LETTERS + line;
}

/** The same cakes with weights that leave room for the price, and the names of those with a text that isn't whole. */
export async function fitPoster(items: readonly PosterItem[]): Promise<{ items: PosterItem[]; shortened: string[] }> {
  const texts = items.map((item) => `${item.weightLabel}${item.price}${item.description}`).join(' ');
  await loadFonts([META, DESCRIPTION], `${texts}${BETWEEN}…`);
  const { ctx } = createCanvas(1, 1);
  const shortened: string[] = [];
  const fitted = items.map((item) => {
    ctx.font = META;
    const room = WIDTH - ctx.measureText(BETWEEN + item.price).width - 1;
    const weightLabel = truncate(ctx, item.weightLabel, room);
    ctx.font = DESCRIPTION;
    const cut = weightLabel !== item.weightLabel || wrap(ctx, item.description, WIDTH, 99).length > 2;
    if (cut) shortened.push(item.name);
    return { ...item, weightLabel };
  });
  return { items: fitted, shortened };
}
