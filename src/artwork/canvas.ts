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

/**
 * A text as the characters a reader sees: an emoji joined from several, or a letter
 * with its accent typed separately, stays in one piece.
 */
export function graphemes(text: string): string[] {
  // Older phones have no segmenter. Whole code points are the next best thing.
  if (typeof Intl.Segmenter !== 'function') return Array.from(text);
  return Array.from(new Intl.Segmenter().segment(text), (part) => part.segment);
}

/** `text` with characters taken off the end until it fits with … after it. */
function cutForEllipsis(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const chars = graphemes(text);
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop();
  return chars.join('');
}

/** Cuts a text to the width in the current font, ending it with … when something was cut. */
export function truncate(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  return `${cutForEllipsis(ctx, text, maxWidth).trimEnd()}…`;
}

/**
 * The poster's line breaking, as the old app did it: at most `maxLines` lines, and
 * whatever is left goes onto the last one, which is then cut with …. A single word
 * wider than a line stays whole unless it is on the last one.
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
  const cut = cutForEllipsis(ctx, kept[last]!, maxWidth);
  if (cut !== kept[last]) kept[last] = `${cut.trimEnd()}…`;
  return kept;
}

/**
 * Line breaking where nothing may stick out: a word wider than a line carries on
 * on the next one. Only the last allowed line is ever cut with ….
 */
export function wrapBreaking(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const fits = (candidate: string) => ctx.measureText(candidate).width <= maxWidth;
  const lines: string[] = [];
  let line = '';

  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (fits(longer)) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const char of graphemes(word)) {
      if (line && !fits(line + char)) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) lines.push(line);

  if (lines.length <= maxLines) return lines;
  const rest = lines.slice(maxLines - 1).join(' ');
  return [...lines.slice(0, maxLines - 1), truncate(ctx, rest, maxWidth)];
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

const unquoted = (name: string) => name.replace(/["']/g, '');

const failedOf = (families: Set<string>): string[] =>
  [...document.fonts]
    .filter((face) => face.status === 'error')
    .map((face) => unquoted(face.family))
    .filter((family) => families.has(family));

/**
 * Safari never answers `document.fonts.load` when a download fails: it only marks the font. So
 * this looks, and fails for it. `loading` is what she waits for.
 */
async function unlessFailed(families: Set<string>, loading: Promise<unknown>): Promise<void> {
  let timer: number | undefined;
  const failing = new Promise<never>((_, reject) => {
    timer = window.setInterval(() => {
      const [failed] = failedOf(families);
      if (failed) reject(new Error(`Font could not be downloaded: ${failed}`));
    }, 100);
  });
  try {
    await Promise.race([loading, failing]);
  } finally {
    window.clearInterval(timer);
  }
}

/**
 * A font that failed to download stays failed for as long as the page is open.
 * Writing its @font-face rules again makes the browser treat it as new.
 */
function renewFailedFonts(families: Set<string>): void {
  const failed = new Set(failedOf(families));
  if (!failed.size) return;

  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // a stylesheet from elsewhere, which can't hold our fonts
    }
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i]!;
      if (!(rule instanceof CSSFontFaceRule)) continue;
      if (!failed.has(unquoted(rule.style.getPropertyValue('font-family')))) continue;
      const source = rule.cssText;
      sheet.deleteRule(i);
      sheet.insertRule(source, i);
    }
  }
}

/**
 * Loads the bundled faces before drawing: a canvas never waits for a font.
 * `text` is what will be written, so accented and Cyrillic letters are loaded too.
 * Fails rather than letting a drawing go out in a stand-in font, and can be tried
 * again once the connection is back.
 */
export async function loadFonts(fonts: string[], text: string): Promise<void> {
  await Promise.all([
    import('@fontsource/dm-serif-display/400.css'),
    import('@fontsource-variable/fraunces/opsz.css'),
    import('@fontsource/ibm-plex-mono/400.css'),
    import('@fontsource/ibm-plex-mono/500.css'),
    import('@fontsource/ibm-plex-mono/600.css'),
  ]);
  // The first quoted name in each is the face we ship; the rest are stand-ins.
  const families = new Set(fonts.map((font) => /"([^"]+)"/.exec(font)?.[1] ?? ''));
  renewFailedFonts(families);
  await unlessFailed(families, Promise.all(
    fonts.map(async (font) => {
      const faces = await document.fonts.load(font, text);
      if (!faces.length) throw new Error(`Font is not available: ${font}`);
    }),
  ));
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
