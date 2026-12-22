/**
 * Instagram story menus, 1080 × 1920. The look is the old app's fixed Fofa template,
 * number for number; cakes are grouped by type and split over as many slides as needed.
 */
import type { CakeType } from '../domain/types';
import { createCanvas, fillCircle, loadFonts, rng, seedFrom, truncate, wrap } from './canvas';

export { fileName } from './canvas';

export interface PosterItem {
  id: string;
  name: string;
  type: CakeType;
  weightLabel: string;
  price: string;
  description: string;
}

export interface Section {
  type: CakeType;
  label: string;
  items: PosterItem[];
}

export interface Slide {
  sections: Section[];
  itemCount: number;
  usedHeight: number;
}

const W = 1080;
const H = 1920;
const MAX_ITEMS_PER_SLIDE = 5;

const HEADER_BASE = 350;
const ARCH_CENTER_X = W / 2;
const ARCH_CENTER_Y = 285;
const ARCH_RADIUS = 245;
const CONTENT_LEFT = 160;
const CONTENT_RIGHT = 920;
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT;
const BODY_TOP = 455;
const ITEM_HEIGHT = 200;
const SECTION_HEADING_HEIGHT = 62;

// The pre-order block sits in the footer rather than leaving an empty band below it.
const FOOTER_BADGE_Y = H - 245;
const FOOTER_DOTS_Y = H - 156;
const FOOTER_TEXT_Y = H - 114;
const BODY_HEIGHT = FOOTER_BADGE_Y - BODY_TOP - 34;

const PAPER = '#FBF5EF';
const INK = '#171716';
const INK_SOFT = '#344044';
const CARAMEL = '#6D321E';
const BERRY = '#B52049';
const GLAZE = '#F3ADB9';
const DOT = '#E995A5';

const DISPLAY = '"DM Serif Display",Georgia,serif';
const MONO = '"IBM Plex Mono",Menlo,monospace';

const FONT = {
  title: `400 92px ${DISPLAY}`,
  name: `400 46px ${DISPLAY}`,
  heading: `400 31px ${DISPLAY}`,
  badge: `400 27px ${DISPLAY}`,
  meta: `600 26px ${MONO}`,
  handle: `500 20px ${MONO}`,
  description: `400 18px ${MONO}`,
};

const TITLE = 'Menu';
const PREORDER = 'Pre-order 3 days ahead';
const HANDLE = '@fofa.porto';
const UNTITLED = 'Untitled cake';

/** In the order they appear on the menu. */
const TYPES: { type: CakeType; label: string }[] = [
  { type: 'cheesecake', label: 'Cheesecakes' },
  { type: 'cake', label: 'Cakes' },
  { type: 'dessert', label: 'Desserts' },
];

/**
 * Headings take real height, so slides are packed by both count and height:
 * a heading is never left on its own and the footer stays clear.
 */
export function packSlides(items: PosterItem[]): Slide[] {
  const slides: Slide[] = [];
  let slide: Slide | null = null;
  const nextSlide = (): Slide => {
    const fresh: Slide = { sections: [], itemCount: 0, usedHeight: 0 };
    slides.push(fresh);
    return fresh;
  };

  for (const { type, label } of TYPES) {
    const ofType = items.filter((item) => item.type === type);
    let offset = 0;
    while (offset < ofType.length) {
      slide ??= nextSlide();

      const roomByCount = MAX_ITEMS_PER_SLIDE - slide.itemCount;
      const roomByHeight = Math.floor(
        (BODY_HEIGHT - slide.usedHeight - SECTION_HEADING_HEIGHT) / ITEM_HEIGHT,
      );
      const count = Math.min(roomByCount, roomByHeight, ofType.length - offset);
      if (count < 1) {
        slide = nextSlide();
        continue;
      }

      slide.sections.push({ type, label, items: ofType.slice(offset, offset + count) });
      slide.itemCount += count;
      slide.usedHeight += SECTION_HEADING_HEIGHT + count * ITEM_HEIGHT;
      offset += count;

      if (offset < ofType.length) slide = nextSlide();
    }
  }

  return slides.length ? slides : [{ sections: [], itemCount: 0, usedHeight: 0 }];
}

interface Artwork {
  seal: HTMLImageElement;
  heart: HTMLImageElement;
}

async function loadImage(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

/**
 * The build writes these small pictures into the code, so they are there offline and
 * never taint the canvas. Named by address rather than imported, so that packSlides
 * needs no bundler, and so that a failed load can simply be tried again.
 */
async function loadArtwork(): Promise<Artwork> {
  const [seal, heart] = await Promise.all([
    loadImage(new URL('./images/seal.png', import.meta.url).href),
    loadImage(new URL('./images/heart.png', import.meta.url).href),
  ]);
  return { seal, heart };
}

type Context = CanvasRenderingContext2D;
type Random = () => number;

function paperTexture(ctx: Context, rand: Random): void {
  ctx.save();
  for (let i = 0; i < 620; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const radius = rand() * 1.15 + 0.18;
    ctx.fillStyle = `rgba(111,70,48,${(0.018 + rand() * 0.024).toFixed(3)})`;
    fillCircle(ctx, x, y, radius);
  }
  ctx.restore();
}

/** The arch over the header: up the left side, round the top, down the right. */
function archGeometry(inset: number) {
  const radius = ARCH_RADIUS - inset;
  return {
    radius,
    left: ARCH_CENTER_X - radius,
    right: ARCH_CENTER_X + radius,
    base: HEADER_BASE + inset,
  };
}

function traceArch(ctx: Context, inset: number): void {
  const { radius, left, right, base } = archGeometry(inset);
  const top = ARCH_CENTER_Y - radius;
  const bend = radius * 0.5522847498;

  ctx.lineTo(left, ARCH_CENTER_Y);
  ctx.bezierCurveTo(left, ARCH_CENTER_Y - bend, ARCH_CENTER_X - bend, top, ARCH_CENTER_X, top);
  ctx.bezierCurveTo(ARCH_CENTER_X + bend, top, right, ARCH_CENTER_Y - bend, right, ARCH_CENTER_Y);
  ctx.lineTo(right, base);
}

/** The closed shape that is filled with paper. */
function archCapPath(ctx: Context): void {
  const { left, base } = archGeometry(0);
  ctx.beginPath();
  ctx.moveTo(left, base);
  traceArch(ctx, 0);
  ctx.closePath();
}

/** The open line from edge to edge that runs over the arch. */
function archBoundaryPath(ctx: Context, inset: number): void {
  const { left, base } = archGeometry(inset);
  ctx.beginPath();
  ctx.moveTo(0, base);
  ctx.lineTo(left, base);
  traceArch(ctx, inset);
  ctx.lineTo(W, base);
}

function drawHeader(ctx: Context, artwork: Artwork, rand: Random): void {
  ctx.fillStyle = GLAZE;
  ctx.fillRect(0, 0, W, HEADER_BASE);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, HEADER_BASE);
  ctx.clip();
  for (let i = 0; i < 360; i++) {
    const x = rand() * W;
    const y = rand() * (HEADER_BASE + 25);
    ctx.fillStyle = `rgba(129,47,65,${(0.014 + rand() * 0.024).toFixed(3)})`;
    ctx.fillRect(x, y, rand() * 1.5 + 0.2, rand() * 1.5 + 0.2);
  }
  ctx.restore();

  // The ivory arch is the signature frame.
  archCapPath(ctx);
  ctx.fillStyle = PAPER;
  ctx.fill();

  ctx.save();
  archCapPath(ctx);
  ctx.clip();
  paperTexture(ctx, rand);
  ctx.restore();

  ctx.save();
  archBoundaryPath(ctx, 0);
  ctx.strokeStyle = BERRY;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  archBoundaryPath(ctx, 10);
  ctx.strokeStyle = 'rgba(181,32,73,.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  ctx.drawImage(artwork.seal, 482, 102, 116, 134);

  ctx.fillStyle = BERRY;
  ctx.font = FONT.title;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(TITLE, W / 2, 313);
}

function dottedRule(ctx: Context, y: number, startX: number): void {
  ctx.save();
  ctx.fillStyle = DOT;
  for (let x = startX; x <= CONTENT_RIGHT; x += 9) fillCircle(ctx, x, y, 2.1);
  ctx.restore();
}

function drawSectionHeading(ctx: Context, label: string, top: number): void {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = BERRY;
  ctx.font = FONT.heading;
  ctx.fillText(label, CONTENT_LEFT, top + 34);

  const ruleStart = CONTENT_LEFT + ctx.measureText(label).width + 22;
  if (ruleStart < CONTENT_RIGHT - 20) dottedRule(ctx, top + 25, ruleStart);
  ctx.restore();
}

const metaLine = (item: PosterItem) => [item.weightLabel, item.price].filter(Boolean).join('  ·  ');

function drawItem(ctx: Context, item: PosterItem, top: number): void {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = FONT.name;
  ctx.fillText(truncate(ctx, item.name || UNTITLED, CONTENT_WIDTH), CONTENT_LEFT, top + 50);

  const meta = metaLine(item);
  if (meta) {
    ctx.fillStyle = CARAMEL;
    ctx.font = FONT.meta;
    ctx.fillText(truncate(ctx, meta, CONTENT_WIDTH), CONTENT_LEFT, top + 92);
  }

  if (item.description) {
    ctx.fillStyle = INK_SOFT;
    ctx.font = FONT.description;
    wrap(ctx, item.description, CONTENT_WIDTH, 2).forEach((line, i) => {
      ctx.fillText(line, CONTENT_LEFT, top + 132 + i * 23);
    });
  }
}

function drawSections(ctx: Context, sections: Section[]): void {
  let cursor = BODY_TOP;
  for (const section of sections) {
    drawSectionHeading(ctx, section.label, cursor);
    cursor += SECTION_HEADING_HEIGHT;
    for (const item of section.items) {
      drawItem(ctx, item, cursor);
      cursor += ITEM_HEIGHT;
    }
  }
}

function scallopedPill(ctx: Context, x: number, y: number, width: number, height: number): void {
  const radius = height / 2;
  const step = 24;

  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  for (let px = x + radius; px < x + width - radius; px += step) {
    const end = Math.min(px + step, x + width - radius);
    ctx.quadraticCurveTo((px + end) / 2, y - 5, end, y);
  }
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  for (let px = x + width - radius; px > x + radius; px -= step) {
    const end = Math.max(px - step, x + radius);
    ctx.quadraticCurveTo((px + end) / 2, y + height + 5, end, y + height);
  }
  ctx.quadraticCurveTo(x, y + height, x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFooter(ctx: Context, artwork: Artwork): void {
  const x = 350;
  const y = FOOTER_BADGE_Y;
  const width = 400;
  const height = 70;
  const mid = W / 2;

  ctx.save();
  scallopedPill(ctx, x, y, width, height);
  ctx.fillStyle = 'rgba(243,173,185,.45)';
  ctx.fill();
  ctx.strokeStyle = '#DC7F91';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Three short strokes on each side of the badge.
  ctx.strokeStyle = DOT;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  const right = x + width;
  const strokes = [
    [x - 38, y + 20, x - 24, y + 29],
    [x - 45, y + 40, x - 27, y + 40],
    [x - 38, y + 60, x - 24, y + 51],
    [right + 38, y + 20, right + 24, y + 29],
    [right + 45, y + 40, right + 27, y + 40],
    [right + 38, y + 60, right + 24, y + 51],
  ] as const;
  for (const [fromX, fromY, toX, toY] of strokes) {
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();
  }

  ctx.drawImage(artwork.heart, x + 30, y + 15, 40, 39);

  ctx.fillStyle = BERRY;
  ctx.font = FONT.badge;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(PREORDER, x + 82, y + 45);

  ctx.fillStyle = DOT;
  for (const dotX of [mid - 24, mid, mid + 24]) fillCircle(ctx, dotX, FOOTER_DOTS_Y, 3);

  ctx.fillStyle = CARAMEL;
  ctx.font = FONT.handle;
  ctx.textAlign = 'center';
  ctx.fillText(HANDLE, mid, FOOTER_TEXT_Y);
  ctx.restore();
}

/** Everything that may be written, so the right parts of each font get loaded. */
function allText(items: PosterItem[]): string {
  const fixed = [TITLE, PREORDER, HANDLE, UNTITLED, '·…', ...TYPES.map((type) => type.label)];
  const own = items.map((item) => `${item.name}${item.weightLabel}${item.price}${item.description}`);
  return [...fixed, ...own].join(' ');
}

export async function drawPoster(items: PosterItem[]): Promise<HTMLCanvasElement[]> {
  const [artwork] = await Promise.all([loadArtwork(), loadFonts(Object.values(FONT), allText(items))]);
  const seed = seedFrom(`fofa-menu|${items.map((item) => `${item.id || item.name}|${item.type}`).join(',')}`);

  // Already the size of a story, so it is not scaled up for sharp screens:
  // several huge slides can run a phone out of canvas memory.
  return packSlides(items).map((slide, index) => {
    const { canvas, ctx } = createCanvas(W, H);
    const rand = rng(seed + index);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    paperTexture(ctx, rand);
    drawHeader(ctx, artwork, rand);
    drawSections(ctx, slide.sections);
    drawFooter(ctx, artwork);
    return canvas;
  });
}
