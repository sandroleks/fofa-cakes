/**
 * The ticket she sends to a customer: a narrow slip of off-white paper with a torn
 * bottom edge. It says what the cake is and what it costs to buy, and nothing about
 * what it costs to make.
 */
import { createCanvas, fillCircle, loadFonts, rng, seedFrom, truncate, wrap } from './canvas';

export { fileName } from './canvas';

/** Finished texts, ready to write. */
export interface TicketContent {
  name: string;
  tin: string | null;
  weight: string;
  description: string;
  date: string;
  price: string;
}

const W = 520;
const PAD = 38;
const INNER = W - PAD * 2;

const PAPER = '#FBF6F1';
const INK = '#2A211E';
const INK_70 = 'rgba(42,33,30,.70)';
const INK_44 = 'rgba(42,33,30,.44)';
const HAIR = 'rgba(42,33,30,.16)';
const CARAMEL = '#8A4B2A';
const GLAZE = '#F0A6B6';

const DISPLAY = '"Fraunces Variable",Georgia,serif';
const MONO = '"IBM Plex Mono",Menlo,monospace';

const FONT = {
  name: `600 37px ${DISPLAY}`,
  price: `600 46px ${DISPLAY}`,
  brand: `600 27px ${DISPLAY}`,
  label: `500 11px ${MONO}`,
  small: `400 11px ${MONO}`,
  weight: `600 15px ${MONO}`,
  description: `400 14px ${MONO}`,
};

const PRICE = 'Price';
const BRAND = 'Fofa';
const HANDLE = '@fofa.porto · Porto';
const UNTITLED = 'Untitled cake';

type Context = CanvasRenderingContext2D;
type Paint = (ctx: Context) => void;

/** Letter-spaced capitals, one letter at a time: not every browser can space text. */
function tracked(ctx: Context, text: string, x: number, spacing: number, align: CanvasTextAlign, y: number) {
  const chars = Array.from(text.toUpperCase());
  const widths = chars.map((char) => ctx.measureText(char).width);
  const total = widths.reduce((sum, width) => sum + width + spacing, -spacing);
  let next = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  ctx.textAlign = 'left';
  chars.forEach((char, i) => {
    ctx.fillText(char, next, y);
    next += widths[i]! + spacing;
  });
}

/**
 * Works out where everything goes, from top to bottom. The slip is exactly as tall
 * as what is on it, so a ticket with little to say is shorter, not emptier.
 */
function compose(measure: Context, content: TicketContent) {
  const paints: Paint[] = [];
  let y = 46;

  const write = (text: string, font: string, colour: string, baseline: number, align: CanvasTextAlign = 'left') => {
    paints.push((ctx) => {
      ctx.font = font;
      ctx.fillStyle = colour;
      ctx.textAlign = align;
      ctx.fillText(text, align === 'center' ? W / 2 : PAD, baseline);
    });
  };
  const writeTracked = (
    text: string,
    font: string,
    spacing: number,
    baseline: number,
    align: 'left' | 'right' | 'center',
  ) => {
    const x = align === 'left' ? PAD : align === 'right' ? W - PAD : W / 2;
    paints.push((ctx) => {
      ctx.font = font;
      ctx.fillStyle = INK_44;
      tracked(ctx, text, x, spacing, align, baseline);
    });
  };
  const rule = (dashed: boolean) => {
    const top = y;
    paints.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = HAIR;
      ctx.lineWidth = 1;
      if (dashed) ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD, top + 0.5);
      ctx.lineTo(W - PAD, top + 0.5);
      ctx.stroke();
      ctx.restore();
    });
    y += 1;
  };
  const lines = (text: string, font: string, maxLines: number) => {
    measure.font = font;
    return wrap(measure, text, INNER, maxLines).map((line) => truncate(measure, line, INNER));
  };

  // What the cake physically is, and when it was priced.
  if (content.tin) writeTracked(content.tin, FONT.label, 1.4, y, 'left');
  writeTracked(content.date, FONT.label, 1.4, y, 'right');
  y += 22;

  for (const line of lines(content.name || UNTITLED, FONT.name, 4)) {
    write(line, FONT.name, INK, y + 30);
    y += 40;
  }
  y += 18;
  rule(false);

  const weight = lines(content.weight, FONT.weight, 2);
  const description = lines(content.description, FONT.description, 6);
  if (weight.length || description.length) {
    y += 16;
    for (const line of weight) {
      write(line, FONT.weight, CARAMEL, y + 15);
      y += 22;
    }
    if (weight.length && description.length) y += 6;
    for (const line of description) {
      write(line, FONT.description, INK_70, y + 14);
      y += 21;
    }
    y += 16;
    rule(true);
  }

  y += 22;
  writeTracked(PRICE, FONT.label, 1.6, y + 11, 'left');
  y += 20;
  measure.font = FONT.price;
  write(truncate(measure, content.price, INNER), FONT.price, CARAMEL, y + 38);
  y += 52;

  y += 18;
  rule(true);
  y += 24;
  write(BRAND, FONT.brand, CARAMEL, y + 20, 'center');
  writeTracked(HANDLE, FONT.small, 1.6, y + 40, 'center');
  y += 52;

  y += 34; // room for the tear
  return { height: y, paints };
}

/** The slip, with a ragged bottom edge. */
function paperPath(ctx: Context, height: number, rand: () => number): void {
  const tearTop = height - 26;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, tearTop);
  let x = W;
  while (x > 0) {
    x = Math.max(0, x - (6 + rand() * 13));
    ctx.lineTo(x, tearTop + rand() * 20);
  }
  ctx.lineTo(0, tearTop);
  ctx.closePath();
}

function speckle(ctx: Context, height: number, rand: () => number): void {
  ctx.save();
  for (let i = 0; i < 140; i++) {
    const x = rand() * W;
    const y = rand() * (height - 30);
    const radius = rand() * 0.9 + 0.2;
    ctx.fillStyle = `rgba(138,75,42,${(0.035 + rand() * 0.045).toFixed(3)})`;
    fillCircle(ctx, x, y, radius);
  }
  ctx.restore();
}

export async function drawTicket(content: TicketContent): Promise<HTMLCanvasElement> {
  const written = [content.name, content.tin ?? '', content.weight, content.description, content.date, content.price]
    .concat(PRICE, BRAND, HANDLE, UNTITLED, '…')
    .join(' ');
  // Capitals are drawn for the tracked lines, so load those letters too.
  await loadFonts(Object.values(FONT), `${written} ${written.toUpperCase()}`);

  const { height, paints } = compose(createCanvas(W, 1).ctx, content);
  const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  const { canvas, ctx } = createCanvas(W * scale, height * scale);
  ctx.scale(scale, scale);

  const rand = rng(seedFrom(`${content.name || UNTITLED}|${height}`));
  paperPath(ctx, height, rand);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.clip();
  speckle(ctx, height, rand);

  // A thin glaze-pink stripe down the left edge, the only decoration.
  ctx.fillStyle = GLAZE;
  ctx.fillRect(0, 0, 5, height);

  ctx.textBaseline = 'alphabetic';
  for (const paint of paints) paint(ctx);
  return canvas;
}
