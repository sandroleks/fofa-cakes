import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { graphemes } from '../../src/artwork/canvas';
import { fileName, packSlides, type PosterItem } from '../../src/artwork/poster';
import type { CakeType } from '../../src/domain/types';

interface OldSlide {
  sections: { type: string; label: string; items: { name: string }[] }[];
  itemCount: number;
  usedHeight: number;
}
interface OldScripts {
  S: { RECIPE_TYPES: unknown; recipeTypeLabel(type: string): string };
  Menu: {
    packSlides(sections: unknown): OldSlide[];
    buildSections(models: unknown, types: unknown): unknown;
    buildItemModels(items: unknown): unknown;
  };
}

/** Runs the real old scripts. The old packer is private, so it is exposed on the way in. */
function loadOldMenu(): OldScripts {
  const window: Record<string, unknown> = {};
  const context = vm.createContext({ window });
  for (const name of ['format', 'units', 'store', 'menu']) {
    let source = readFileSync(`legacy/js/${name}.js`, 'utf8');
    if (name === 'menu') {
      const exposed = source.replace(
        'return { render: render,',
        'return { packSlides: packSlides, buildSections: buildSections, buildItemModels: buildItemModels, render: render,',
      );
      expect(exposed).not.toBe(source);
      source = exposed;
    }
    vm.runInContext(source, context);
    Object.assign(context, window);
  }
  return window as unknown as OldScripts;
}

const item = (index: number, type: CakeType): PosterItem => ({
  id: `id-${index}`,
  name: `Cake ${index}`,
  type,
  weightLabel: '1 kg',
  price: '30,00 €',
  description: 'Soft.',
});

const mixes: Record<string, CakeType[]> = {
  'taking turns': ['dessert', 'cake', 'cheesecake'],
  'one type': ['cake'],
  'mostly one type': ['cheesecake', 'cheesecake', 'cheesecake', 'cheesecake', 'dessert'],
  'blocks of four': ['cake', 'cake', 'cake', 'cake', 'cheesecake', 'cheesecake', 'cheesecake', 'cheesecake'],
};

const simplify = (slides: OldSlide[]) =>
  slides.map((slide) => ({
    itemCount: slide.itemCount,
    usedHeight: slide.usedHeight,
    sections: slide.sections.map((section) => ({
      type: section.type,
      label: section.label,
      names: section.items.map((entry) => entry.name),
    })),
  }));

describe('packSlides', () => {
  const { S, Menu } = loadOldMenu();

  for (const count of [0, 1, 5, 6, 12]) {
    for (const [mix, types] of Object.entries(mixes)) {
      it(`packs ${count} cakes, ${mix}, like the old app`, () => {
        const items = Array.from({ length: count }, (_, i) => item(i, types[i % types.length]!));
        const models = Menu.buildItemModels(
          items.map((entry) => ({ ...entry, typeLabel: S.recipeTypeLabel(entry.type) })),
        );
        const old = Menu.packSlides(Menu.buildSections(models, S.RECIPE_TYPES));

        expect(simplify(packSlides(items))).toEqual(simplify(old));
      });
    }
  }

  it('hands the cakes back untouched', () => {
    const only = item(1, 'cake');
    expect(packSlides([only])[0]!.sections[0]!.items[0]).toBe(only);
  });
});

describe('fileName', () => {
  it('names posters by date, numbered when there are several', () => {
    expect(fileName('menu', '2026-12-22')).toBe('fofa-menu-2026-12-22.png');
    expect(fileName('menu', '2026-12-22', 2)).toBe('fofa-menu-2026-12-22-2.png');
  });

  it('names a ticket after the cake, as the old app did', () => {
    expect(fileName('ticket', 'Crème Brûlée (big)!')).toBe('fofa-creme-brulee-big.png');
    expect(fileName('ticket', '  ')).toBe('fofa-cake.png');
  });
});

describe('graphemes', () => {
  const text = 'ae\u0301👩‍👩‍👧‍👦🇵🇹';

  it('splits a text into what a reader sees as characters', () => {
    expect(graphemes(text)).toEqual(['a', 'e\u0301', '👩‍👩‍👧‍👦', '🇵🇹']);
  });

  it('falls back to whole code points without Intl.Segmenter', () => {
    vi.stubGlobal('Intl', {});
    try {
      expect(graphemes(text)).toEqual(Array.from(text));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
