import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { PosterItem } from '../../src/artwork/poster';
import type { TicketContent } from '../../src/artwork/ticket';
import { costCake } from '../../src/domain/cost';
import { eur } from '../../src/domain/format';
import type { Cake, CakeType, Ingredient } from '../../src/domain/types';

const POSTER = '/src/artwork/poster.ts';
const TICKET = '/src/artwork/ticket.ts';

let outside: string[];

test.beforeEach(async ({ page, baseURL }) => {
  outside = [];
  const home = new URL(baseURL!).host;
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'data:' || url.host === home) return route.fallback();
    outside.push(url.href);
    return route.abort();
  });
  // An empty page on the dev server, so the app itself never starts.
  await page.route('**/artwork-test', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>artwork</title>' }),
  );
  await page.goto('/artwork-test');
});

test.afterEach(() => {
  expect(outside).toEqual([]);
});

const cake = (name: string, type: CakeType, extra: Partial<PosterItem> = {}): PosterItem => ({
  id: name,
  name,
  type,
  weightLabel: '1,2 kg',
  price: '38,00 €',
  description: 'Vanilla sponge with mascarpone cream and fresh berries.',
  ...extra,
});

const MENU: PosterItem[] = [
  cake('Napoleon', 'cake'),
  cake('Basque cheesecake', 'cheesecake', { description: '' }),
  cake('Pavlova', 'dessert', { weightLabel: '', description: 'Crisp meringue, soft inside.' }),
  cake('Sernik z żurawiną i białą czekoladą na kruchym maślanym spodzie', 'cheesecake'),
  cake('Honey cake', 'cake', {
    description:
      'Eight thin honey layers with sour cream, left overnight until soft, finished with crumbs and a little salted caramel on top for those who like it.',
  }),
  cake('Carrot cake', 'cake', { weightLabel: '900 g' }),
  cake('', 'dessert', { price: '', weightLabel: '' }),
  cake('Éclairs', 'dessert'),
];

/** Draws the same menu with the old scripts and the new module, and compares the pixels. */
async function compareWithOldApp(page: Page, items: PosterItem[]) {
  const drawn = await page.evaluate(
    async ([path, list]) => {
      const used = new Map<string, Set<string>>();
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
        if (!used.has(this.font)) used.set(this.font, new Set());
        used.get(this.font)!.add(text);
        original.call(this, text, x, y);
      };
      const { drawPoster } = (await import(/* @vite-ignore */ path)) as typeof import('../../src/artwork/poster');
      const canvases = await drawPoster(list);
      CanvasRenderingContext2D.prototype.fillText = original;
      Object.assign(window, { newCanvases: canvases });

      const loaded = [...document.fonts].filter((face) => face.status === 'loaded');
      return [...used].map(([font, texts]) => {
        const family = /"([^"]+)"/.exec(font)?.[1] ?? '';
        return {
          font,
          ready: document.fonts.check(font, [...texts].join('')),
          // check() is also true for a family nobody declared, so look for the face itself.
          declared: loaded.some((face) => face.family.replaceAll('"', '') === family),
        };
      });
    },
    [POSTER, items] as const,
  );

  for (const name of ['format', 'units', 'store', 'menu-assets', 'menu']) {
    await page.addScriptTag({ content: readFileSync(`legacy/js/${name}.js`, 'utf8') });
  }

  const slides = await page.evaluate(async (list) => {
    const old = window as unknown as {
      newCanvases: HTMLCanvasElement[];
      S: { RECIPE_TYPES: unknown; recipeTypeLabel(type: string): string };
      Menu: { render(options: unknown): Promise<{ slides: { canvas: HTMLCanvasElement }[] }> };
    };
    const result = await old.Menu.render({
      items: list.map((item) => ({ ...item, typeLabel: old.S.recipeTypeLabel(item.type) })),
      types: old.S.RECIPE_TYPES,
    });
    const pixels = (canvas: HTMLCanvasElement) =>
      canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;

    return {
      oldCount: result.slides.length,
      each: old.newCanvases.map((canvas, index) => {
        const before = result.slides[index]!.canvas;
        const a = pixels(before);
        const b = pixels(canvas);
        let different = 0;
        for (let i = 0; i < a.length; i += 4) {
          if ([0, 1, 2, 3].some((c) => Math.abs(a[i + c]! - b[i + c]!) > 16)) different++;
        }
        return {
          size: [canvas.width, canvas.height],
          oldSize: [before.width, before.height],
          fraction: different / (a.length / 4),
        };
      }),
    };
  }, items);

  return { fonts: drawn, ...slides };
}

test('the posters look like the old ones', async ({ page }) => {
  const { fonts, each, oldCount } = await compareWithOldApp(page, MENU);

  expect(fonts.length).toBeGreaterThanOrEqual(6);
  for (const font of fonts) expect(font, font.font).toMatchObject({ ready: true, declared: true });

  expect(each).toHaveLength(oldCount);
  expect(oldCount).toBe(2);
  for (const [index, slide] of each.entries()) {
    console.log(`slide ${index + 1}: ${(slide.fraction * 100).toFixed(4)} % of pixels differ`);
    expect(slide.size).toEqual([1080, 1920]);
    expect(slide.oldSize).toEqual([1080, 1920]);
    expect(slide.fraction).toBeLessThan(0.005);
  }
});

interface Written {
  text: string;
  left: number;
  right: number;
}

/** Draws a ticket and returns every piece of text put on it. */
function writtenOnTicket(page: Page, content: TicketContent) {
  return page.evaluate(
    async ([path, ticket]) => {
      const written: Written[] = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
        const width = this.measureText(text).width;
        const left = this.textAlign === 'right' ? x - width : this.textAlign === 'center' ? x - width / 2 : x;
        written.push({ text, left, right: left + width });
        original.call(this, text, x, y);
      };
      const { drawTicket } = (await import(/* @vite-ignore */ path)) as typeof import('../../src/artwork/ticket');
      const canvas = await drawTicket(ticket);
      CanvasRenderingContext2D.prototype.fillText = original;
      const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
      return { written, width: canvas.width / scale, height: canvas.height / scale };
    },
    [TICKET, content] as const,
  );
}

/** Tracked capitals are drawn letter by letter, so compare without spaces or case. */
const squash = (text: string) => text.replace(/\s/g, '').toLowerCase();

const PANTRY: Ingredient[] = [
  { name: 'Mascarpone', price: 4.79, amount: 500, unit: 'g' as const },
  { name: 'Flour', price: 0.89, amount: 1, unit: 'kg' as const },
  { name: 'Raspberries', price: 3.49, amount: 250, unit: 'g' as const },
].map((item) => ({ ...item, id: item.name, legacyId: null, note: '', checkedOn: null, deletedAt: null }));

for (const myPrice of [null, 57]) {
  test(`the ticket shows none of her costs, ${myPrice === null ? 'suggested price' : 'her own price'}`, async ({ page }) => {
    const priced: Pick<Cake, 'lines' | 'box' | 'energy' | 'delivery' | 'labourHours' | 'markup' | 'myPrice'> = {
      lines: [
        { ingredientId: 'Mascarpone', amount: 450, unit: 'g' },
        { ingredientId: 'Flour', amount: 180, unit: 'g' },
        { ingredientId: 'Raspberries', amount: 200, unit: 'g' },
      ],
      box: 1.5,
      energy: 0.8,
      delivery: 2.3,
      labourHours: 2.25,
      markup: 60,
      myPrice,
    };
    const cost = costCake(priced, (id) => PANTRY.find((item) => item.id === id), { hourlyRate: 12 });
    const content: TicketContent = {
      name: 'Berry layer cake',
      tin: '18 cm tin',
      weight: '1,4 kg',
      description: 'Light sponge, soft cream and fresh berries.',
      date: '22 Dec 2026',
      price: eur(cost.price),
    };

    const { written, width } = await writtenOnTicket(page, content);
    // Letter-by-letter capitals join up with no separator; whole strings are kept apart too.
    const joined = squash(written.map((entry) => entry.text).join(''));

    const forbidden = [
      eur(cost.total),
      eur(cost.keep),
      eur(cost.labour),
      eur(cost.ingredients),
      eur(cost.extras),
      `${((cost.keep / cost.price) * 100).toFixed(1).replace('.', ',')} %`,
      ...(myPrice === null ? [] : [eur(cost.suggestedPrice)]),
      ...cost.lines.map((line) => eur(line.cost)),
      ...PANTRY.map((item) => item.name),
      'Labour',
      'Ingredients',
      'Calculated',
      'Cost',
      'Profit',
      'Margin',
      'Your price',
      '%',
    ];
    for (const text of forbidden) expect(joined, text).not.toContain(squash(text));

    for (const text of [content.name, content.tin!, content.weight, content.description, content.date, 'Price', content.price, 'Fofa', '@fofa.porto · Porto']) {
      expect(joined, text).toContain(squash(text));
    }
    expect(width).toBe(520);
  });
}

test('the ticket keeps long texts on the paper and shrinks when there is little to say', async ({ page }) => {
  const long = await writtenOnTicket(page, {
    name: 'Triple chocolate and salted caramel celebration cake with hazelnut praline Donaudampfschifffahrtsgesellschaftstorte',
    tin: '26 cm tin',
    weight: 'about 3,5 kg, enough for 24 generous slices',
    description:
      'Dark chocolate sponge, milk chocolate mousse, salted caramel, roasted hazelnuts and a glossy ganache. Keep it cold and take it out half an hour before serving.',
    date: '22 Dec 2026',
    price: '1 245,00 €',
  });
  const short = await writtenOnTicket(page, {
    name: 'Pavlova',
    tin: null,
    weight: '',
    description: '',
    date: '22 Dec 2026',
    price: '24,00 €',
  });

  for (const entry of [...long.written, ...short.written]) {
    expect(entry.left, entry.text).toBeGreaterThanOrEqual(37);
    expect(entry.right, entry.text).toBeLessThanOrEqual(483);
  }
  expect(short.height).toBeLessThan(long.height - 100);
  expect(short.written.map((entry) => entry.text)).toContain('Pavlova');
});
