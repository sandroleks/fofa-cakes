import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { fileName, type PosterItem } from '../../src/artwork/poster';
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

/** Desserts only: long single words, accents, Cyrillic, blank and multi-line fields. */
const EDGE_MENU: PosterItem[] = [
  cake('Donaudampfschifffahrtsgesellschaftstortenkapitänsmützenkuchen', 'dessert', {
    weightLabel: 'ungefähreinkilogrammundzweihundertgrammoderauchetwasmehr',
    price: '1234567890123456789012345678901234567890123456789012345678,00 €',
    description: 'Supercalifragilisticexpialidocious'.repeat(3) + ' then short words',
  }),
  cake('Crème brûlée à la Zoë, São João, Łódź, Ærø', 'dessert', { description: 'Pâte sablée, crémeux au café, noisettes grillées.' }),
  cake('Медовик по рецепту бабушки', 'dessert', {
    weightLabel: '1,5 кг',
    description: 'Тонкие медовые коржи со сметанным кремом, настоянные ночь в холодильнике и посыпанные крошкой.',
  }),
  cake('', 'dessert', { weightLabel: '', price: '', description: '' }),
  cake('   ', 'dessert', { weightLabel: '  ', price: ' ', description: '  \n  ' }),
  cake('Two\nline\nname', 'dessert', {
    weightLabel: '1 kg\n8 slices',
    price: '20,00 €\n',
    description: 'First line.\nSecond line.\n\nFourth line, long enough that the whole text has to be cut off somewhere near the end of the second printed line.',
  }),
  cake('Short', 'dessert', { description: 'A word, then Pneumonoultramicroscopicsilicovolcanoconiosisandevenmoreletterstooverflow and the rest.' }),
];

/** Emoji and accents typed as separate marks, long enough to be cut in several places. */
const EMOJI_MENU: PosterItem[] = [
  ...['', 'a', 'ab', 'abc'].map((start) =>
    cake(`${start}${'🍰'.repeat(40)}`, 'cake', { id: `cake-${start}`, description: `${start}${'🍓'.repeat(120)}` }),
  ),
  cake(`Family ${'👩‍👩‍👧‍👦'.repeat(30)}`, 'dessert', { weightLabel: `${'🇵🇹'.repeat(30)}` }),
  cake(`Cafe${' cre\u0300me bru\u0302le\u0301e'.repeat(6)}`, 'dessert', { description: 'e\u0301'.repeat(200) }),
];

interface Call {
  text: string;
  x: number;
  y: number;
  font: string;
  colour: string;
}

/** Draws the same menu with the old scripts and the new module, and compares both. */
async function compareWithOldApp(page: Page, items: PosterItem[]) {
  const fonts = await page.evaluate(
    async ([path, list]) => {
      const calls: Call[] = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
        calls.push({ text, x, y, font: this.font, colour: String(this.fillStyle) });
        original.call(this, text, x, y);
      };
      const { drawPoster } = (await import(/* @vite-ignore */ path)) as typeof import('../../src/artwork/poster');
      const canvases = await drawPoster(list);
      CanvasRenderingContext2D.prototype.fillText = original;
      Object.assign(window, { newCanvases: canvases, newCalls: calls });

      const loaded = [...document.fonts].filter((face) => face.status === 'loaded');
      return [...new Set(calls.map((call) => call.font))].map((font) => {
        const family = /"([^"]+)"/.exec(font)?.[1] ?? '';
        const weight = Number(/(?:^|\s)([1-9]00)\s/.exec(font)?.[1] ?? 400);
        const text = calls.filter((call) => call.font === font).map((call) => call.text).join('');
        return {
          font,
          ready: document.fonts.check(font, text),
          // check() is also true for a family or weight nobody declared, so look for the face itself.
          declared: loaded.some((face) => {
            const [from, to = from] = face.weight.split(' ').map(Number);
            return face.family.replaceAll('"', '') === family && from! <= weight && weight <= to!;
          }),
        };
      });
    },
    [POSTER, items] as const,
  );

  for (const name of ['format', 'units', 'store', 'menu-assets', 'menu']) {
    await page.addScriptTag({ content: readFileSync(`legacy/js/${name}.js`, 'utf8') });
  }

  const compared = await page.evaluate(async (list) => {
    const old = window as unknown as {
      newCanvases: HTMLCanvasElement[];
      newCalls: Call[];
      S: { RECIPE_TYPES: unknown; recipeTypeLabel(type: string): string };
      Menu: { render(options: unknown): Promise<{ slides: { canvas: HTMLCanvasElement }[] }> };
    };
    const oldCalls: Call[] = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      oldCalls.push({ text, x, y, font: this.font, colour: String(this.fillStyle) });
      original.call(this, text, x, y);
    };
    const result = await old.Menu.render({
      items: list.map((item) => ({ ...item, typeLabel: old.S.recipeTypeLabel(item.type) })),
      types: old.S.RECIPE_TYPES,
    });
    CanvasRenderingContext2D.prototype.fillText = original;

    const pixels = (canvas: HTMLCanvasElement) =>
      canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;

    // Which slide each written line is on: every slide starts with its title.
    let slide = -1;
    const slideOf = old.newCalls.map((call) => (call.text === 'Menu' ? ++slide : slide));

    return {
      oldCalls,
      newCalls: old.newCalls,
      oldCount: result.slides.length,
      each: old.newCanvases.map((canvas, index) => {
        const before = result.slides[index]!.canvas;
        const a = pixels(before);
        const b = pixels(canvas);
        // Rows holding a line that was deliberately written differently.
        const excused = old.newCalls.flatMap((call, i) =>
          slideOf[i] === index && call.text !== oldCalls[i]?.text ? [[call.y - 60, call.y + 25] as const] : [],
        );
        let different = 0;
        let differentElsewhere = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]) continue;
          different++;
          const row = Math.floor(i / 4 / canvas.width);
          if (!excused.some(([top, bottom]) => row >= top && row <= bottom)) differentElsewhere++;
        }
        return {
          size: [canvas.width, canvas.height],
          oldSize: [before.width, before.height],
          different,
          differentElsewhere,
        };
      }),
    };
  }, items);

  expect(compared.each).toHaveLength(compared.oldCount);
  for (const slide of compared.each) {
    expect(slide.size).toEqual([1080, 1920]);
    expect(slide.oldSize).toEqual([1080, 1920]);
  }
  for (const font of fonts) expect(font, font.font).toMatchObject({ ready: true, declared: true });
  return { fonts, ...compared };
}

for (const [title, items, slides] of [
  ['mixed', MENU, 2],
  ['edge-case', EDGE_MENU, 2],
  ['empty', [], 1],
] as const) {
  test(`the ${title} menu is the old one, pixel for pixel`, async ({ page }) => {
    const { fonts, each, oldCalls, newCalls } = await compareWithOldApp(page, [...items]);

    // Pixels first: they are the promise. The other two say where to look.
    expect(each.map((slide) => slide.different)).toEqual(Array(slides).fill(0));
    expect(newCalls).toEqual(oldCalls);
    expect(fonts.length).toBeGreaterThanOrEqual(items.length ? 6 : 3);
  });
}

/** True when `cut` ends exactly between two characters, as a reader sees them, of `source`. */
function cutsCleanly(source: string, cut: string): boolean {
  const boundaries = new Set([...new Intl.Segmenter().segment(source)].map((part) => part.index));
  boundaries.add(source.length);
  for (let from = source.indexOf(cut); from >= 0; from = source.indexOf(cut, from + 1)) {
    if (boundaries.has(from + cut.length)) return true;
  }
  return false;
}

test('emoji and accents are never cut in half, and the rest of the poster is the old one', async ({ page }) => {
  const { each, oldCalls, newCalls } = await compareWithOldApp(page, EMOJI_MENU);

  // The old app does cut them, or this test would prove nothing.
  expect(oldCalls.some((call) => !call.text.isWellFormed())).toBe(true);

  const sources = EMOJI_MENU.flatMap((item) => [item.name, item.description, `${item.weightLabel}  ·  ${item.price}`]);
  for (const call of newCalls) {
    expect(call.text.isWellFormed(), call.text).toBe(true);
    if (!call.text.endsWith('…')) continue;
    const cut = call.text.slice(0, -1);
    expect(sources.some((source) => cutsCleanly(source, cut)), call.text).toBe(true);
  }

  const place = ({ text: _, ...rest }: Call) => rest;
  expect(newCalls.map(place)).toEqual(oldCalls.map(place));
  newCalls.forEach((call, i) => {
    if (call.text !== oldCalls[i]!.text) expect(call.text.endsWith('…'), call.text).toBe(true);
  });
  expect(each.map((slide) => slide.differentElsewhere)).toEqual(each.map(() => 0));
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
      const context = CanvasRenderingContext2D.prototype;
      const originals = { fillText: context.fillText, strokeText: context.strokeText };
      for (const method of ['fillText', 'strokeText'] as const) {
        context[method] = function (text, x, y) {
          const width = this.measureText(text).width;
          const left = this.textAlign === 'right' ? x - width : this.textAlign === 'center' ? x - width / 2 : x;
          written.push({ text, left, right: left + width });
          originals[method].call(this, text, x, y);
        };
      }
      const { drawTicket } = (await import(/* @vite-ignore */ path)) as typeof import('../../src/artwork/ticket');
      const canvas = await drawTicket(ticket);
      Object.assign(context, originals);
      const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
      return { written, width: canvas.width / scale, height: canvas.height / scale };
    },
    [TICKET, content] as const,
  );
}

/** A ticket with nothing but a name and a price (and the date every ticket has). */
const bare = (name: string): TicketContent => ({
  name,
  tin: null,
  weight: '',
  description: '',
  date: '22 Dec 2026',
  price: '24,00 €',
});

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
    for (const text of forbidden) {
      expect(joined, text).not.toContain(squash(text));
      // The saved picture is named after the cake, so the name must not give anything away either.
      expect(squash(fileName('ticket', content.name)), text).not.toContain(squash(text));
    }

    // Exactly these, in this order: any other text on the slip fails, whatever it says.
    expect(written.map((entry) => entry.text)).toEqual([
      ...'18 CM TIN',
      ...'22 DEC 2026',
      'Berry layer cake',
      '1,4 kg',
      'Light sponge, soft cream and fresh berries.',
      ...'PRICE',
      eur(cost.price),
      'Fofa',
      ...'@FOFA.PORTO · PORTO',
    ]);
    expect(width).toBe(520);
  });
}

test('a ticket with only a name and price says nothing else', async ({ page }) => {
  const { written } = await writtenOnTicket(page, bare('Pavlova'));

  expect(written.map((entry) => entry.text)).toEqual([
    ...'22 DEC 2026',
    'Pavlova',
    ...'PRICE',
    '24,00 €',
    'Fofa',
    ...'@FOFA.PORTO · PORTO',
  ]);
});

/** The lines between the date and the price label: the name, weight and description. */
function body(written: Written[]): string[] {
  const texts = written.map((entry) => entry.text);
  const from = texts.join('\u0000').split('\u00006\u0000')[1]!.split('\u0000P\u0000R\u0000')[0]!;
  return from.split('\u0000');
}

test('a word wider than the ticket is split over lines, not cut', async ({ page }) => {
  const word = 'Donaudampfschifffahrtsgesellschaftstortenkapitänsmützenkuchen';
  for (const content of [bare(word), { ...bare('Pavlova'), weight: word }, { ...bare('Pavlova'), description: word }]) {
    const { written } = await writtenOnTicket(page, content);
    const lines = body(written).filter((line) => line !== 'Pavlova');

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe(word);
    for (const entry of written) expect(entry.right, entry.text).toBeLessThanOrEqual(483);
  }
});

test('only the last line the ticket allows ends in …', async ({ page }) => {
  for (const [content, allowed] of [
    [bare('Supercalifragilisticexpialidocious'.repeat(8)), 4],
    [bare('cake '.repeat(80)), 4],
    [{ ...bare('Pavlova'), weight: 'x'.repeat(200) }, 2],
    [{ ...bare('Pavlova'), description: `short ${'y'.repeat(600)}` }, 6],
  ] as const) {
    const { written } = await writtenOnTicket(page, content);
    const lines = body(written).filter((line) => line !== 'Pavlova');

    expect(lines).toHaveLength(allowed);
    expect(lines.map((line) => line.endsWith('…'))).toEqual(lines.map((_, i) => i === allowed - 1));
    for (const entry of written) expect(entry.right, entry.text).toBeLessThanOrEqual(483);
  }
});

test('the ticket never cuts an emoji or an accent in half', async ({ page }) => {
  const name = `Cake ${'👩‍👩‍👧‍👦'.repeat(60)}`;
  const description = 'e\u0301'.repeat(400);
  const { written } = await writtenOnTicket(page, { ...bare(name), description, tin: 'e\u0301 🇵🇹' });

  const lines = written.map((entry) => entry.text).filter((text) => text.length > 1);
  for (const line of lines.filter((text) => /👩|e\u0301/u.test(text))) {
    expect(line.isWellFormed()).toBe(true);
    const source = line.includes('👩') ? name : description;
    expect(cutsCleanly(source, line.replace(/…$/, '')), line).toBe(true);
  }
  // Letter-spaced capitals keep a mark with its letter and a flag in one piece.
  expect(written.map((entry) => entry.text).slice(0, 3)).toEqual(['E\u0301', ' ', '🇵🇹']);
});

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

for (const [what, pattern] of [
  ['fonts', '**/*.woff*'],
  ['images', '**/images/*.png*'],
] as const) {
  test(`drawing works again after the ${what} failed to load once`, async ({ page }) => {
    const draw = () =>
      page.evaluate(
        async ([poster, ticket]) => {
          const { drawPoster } = (await import(/* @vite-ignore */ poster)) as typeof import('../../src/artwork/poster');
          const { drawTicket } = (await import(/* @vite-ignore */ ticket)) as typeof import('../../src/artwork/ticket');
          const results = await Promise.allSettled([
            drawPoster([]),
            drawTicket({ name: 'Pavlova', tin: null, weight: '', description: '', date: '1 Dec', price: '1 €' }),
          ]);
          return results.map((result) => (result.status === 'fulfilled' ? 'drawn' : 'rejected'));
        },
        [POSTER, TICKET] as const,
      );

    let blocked = 0;
    await page.route(pattern, (route) => {
      // Vite serves the import of a picture as a script; only the picture itself is cut off.
      if (route.request().resourceType() === 'script') return route.fallback();
      blocked++;
      return route.abort();
    });
    // The ticket has no pictures, so it still draws without them.
    expect(await draw()).toEqual(['rejected', what === 'fonts' ? 'rejected' : 'drawn']);
    expect(await draw()).toEqual(['rejected', what === 'fonts' ? 'rejected' : 'drawn']);
    expect(blocked).toBeGreaterThan(0);

    await page.unroute(pattern);
    expect(await draw()).toEqual(['drawn', 'drawn']);
  });
}
