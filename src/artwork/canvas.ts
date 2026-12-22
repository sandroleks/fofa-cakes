/** What the poster and the ticket share. Nothing here touches the page until it is called. */

/** A stable number from a text, so the same cake always gets the same speckles and tear. */
export function seedFrom(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Repeatable random numbers from 0 up to 1. */
export function rng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

/** Cuts a text to the width in the current font, ending it with … when something was cut. */
export function truncate(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/**
 * Breaks a text into at most `maxLines` lines in the current font. Whatever is left
 * goes onto the last line, which is then cut with …. A single word wider than a line
 * stays whole unless it is on the last one.
 */
export function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  let line = words.shift();
  if (line === undefined) return [];

  const lines: string[] = [];
  while (words.length) {
    const next = words.shift()!;
    const longer: string = `${line} ${next}`;
    if (ctx.measureText(longer).width <= maxWidth) {
      line = longer;
      continue;
    }
    lines.push(line);
    line = next;
    if (lines.length === maxLines - 1) {
      line = [line, ...words].join(' ');
      break;
    }
  }
  lines.push(line);

  const kept = lines.slice(0, maxLines);
  const last = kept.length - 1;
  const chars = Array.from(kept[last]!);
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop();
  if (chars.join('') !== kept[last]) kept[last] = `${chars.join('').trimEnd()}…`;
  return kept;
}

export function fillCircle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  return { canvas, ctx };
}

/**
 * Loads the bundled faces before drawing: a canvas never waits for a font.
 * `text` is what will be written, so accented and Cyrillic letters are loaded too.
 * Fails rather than letting a drawing go out in a stand-in font.
 */
export async function loadFonts(fonts: string[], text: string): Promise<void> {
  await Promise.all([
    import('@fontsource/dm-serif-display/400.css'),
    import('@fontsource-variable/fraunces/opsz.css'),
    import('@fontsource/ibm-plex-mono/400.css'),
    import('@fontsource/ibm-plex-mono/500.css'),
    import('@fontsource/ibm-plex-mono/600.css'),
  ]);
  await Promise.all(fonts.map((font) => document.fonts.load(font, text)));
}

/**
 * The name a saved picture gets. `text` is the date for a menu and the cake's name
 * for a ticket; `index` numbers the slides when there are several.
 */
export function fileName(kind: 'menu' | 'ticket', text: string, index?: number): string {
  const number = index === undefined ? '' : `-${index}`;
  if (kind === 'menu') return `fofa-menu-${text}${number}.png`;

  const slug = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `fofa-${slug || 'cake'}${number}.png`;
}
