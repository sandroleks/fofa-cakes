import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CakeType } from '../../src/domain/types';
import { CAKES, type CakeDrawingName } from '../../src/drawings/cakes';
import { cakeDrawing, cakeTint, ingredientDrawing, ingredientTint } from '../../src/drawings/choose';
import { INGREDIENTS, type IngredientDrawingName } from '../../src/drawings/ingredients';
import { CAKE_TINTS, INGREDIENT_TINTS } from '../../src/drawings/tints';

const cakes: [string, CakeType, CakeDrawingName][] = [
  ['Basque cheesecake', 'cheesecake', 'basque'],
  ['BASQUE CHOCOLATE cheesecake 18 cm', 'cheesecake', 'basque'],
  ['Cheesecake basca', 'cheesecake', 'basque'],
  ['Баскський чизкейк', 'cheesecake', 'basque'],
  ['Баскский чизкейк «Сан-Себастьян»', 'cheesecake', 'basque'],
  ['New York cheesecake', 'cheesecake', 'plainCheesecake'],
  ['Класичний чизкейк', 'cheesecake', 'plainCheesecake'],
  ['Классический чизкейк', 'cake', 'plainCheesecake'],
  ['Cheesecake', 'cheesecake', 'cheesecake'],
  ['Cheesecake', 'cake', 'cheesecake'],
  ['Tarte de queijo', 'dessert', 'cheesecake'],
  ['Strawberry cheesecake', 'cheesecake', 'berryCheesecake'],
  ['Cheesecake de frutos vermelhos', 'cheesecake', 'berryCheesecake'],
  ['Чизкейк з малиною', 'cheesecake', 'berryCheesecake'],
  ['Чизкейк с вишней', 'dessert', 'berryCheesecake'],
  ['Blueberry', 'cheesecake', 'berryCheesecake'],
  ['Pistachio & raspberry cheesecake', 'cheesecake', 'pistachio'],
  ['Bolo de pistácio', 'cake', 'pistachio'],
  ['Фісташковий торт', 'cake', 'pistachio'],
  ['Фисташка-малина', 'cake', 'pistachio'],
  ['Lemon cake', 'cake', 'lemon'],
  ['Bolo de limão', 'cake', 'lemon'],
  ['Tarte de limão merengada', 'dessert', 'lemon'],
  ['Лимонний тарт', 'dessert', 'lemon'],
  ['Chocolate cake', 'cake', 'chocolate'],
  ['Bolo de brigadeiro', 'cake', 'chocolate'],
  ['Торт «Празький»', 'cake', 'chocolate'],
  ['Шоколадный торт с бананом', 'cake', 'chocolate'],
  ['Chocolate and raspberry', 'cake', 'chocolateRaspberry'],
  ['Chocolate and raspberry layer cake with pistachio cream', 'cake', 'chocolateRaspberry'],
  ['Bolo de framboesa e chocolate negro', 'cake', 'chocolateRaspberry'],
  ['П’яна вишня', 'cake', 'chocolateRaspberry'],
  ['Шоколадно-вишневий', 'cake', 'chocolateRaspberry'],
  ['Floresta Negra', 'cake', 'chocolateRaspberry'],
  ['Strawberry and cream', 'cake', 'strawberry'],
  ['Bolo de morango', 'cake', 'strawberry'],
  ['Клубника со сливками', 'cake', 'strawberry'],
  ['Полуничний торт', 'cake', 'strawberry'],
  ['Carrot cake with walnuts', 'cake', 'carrot'],
  ['Bolo de cenoura com chocolate', 'cake', 'carrot'],
  ['Морквяний торт', 'cake', 'carrot'],
  ['Морковный', 'cake', 'carrot'],
  ['Medovik', 'cake', 'honey'],
  ['Медівник', 'cake', 'honey'],
  ['Медовик классический', 'cake', 'honey'],
  ['Bolo de mel', 'cake', 'honey'],
  ['Red Velvet 22 cm', 'cake', 'redVelvet'],
  ['Червоний оксамит', 'cake', 'redVelvet'],
  ['Красный бархат', 'cake', 'redVelvet'],
  ['Coconut cake', 'cake', 'coconut'],
  ['Bolo de coco', 'cake', 'coconut'],
  ['Кокосовий «Рафаелло»', 'cake', 'coconut'],
  ['Salted caramel', 'cake', 'caramel'],
  ['Bolo de doce de leite', 'cake', 'caramel'],
  ['Солона карамель', 'cake', 'caramel'],
  ['Napoleão', 'cake', 'napoleon'],
  ['Торт Наполеон', 'cake', 'napoleon'],
  ['Tiramisù', 'dessert', 'tiramisu'],
  ['Тірамісу', 'dessert', 'tiramisu'],
  ['Fruit tart', 'dessert', 'fruitTart'],
  ['Tarte de morango', 'dessert', 'fruitTart'],
  ['Тарталетки з ягодами', 'dessert', 'fruitTart'],
  ['Brownie with walnuts', 'dessert', 'brownie'],
  ['Брауні', 'dessert', 'brownie'],
  ['Pavlova', 'dessert', 'pavlova'],
  ['Десерт «Павлова» з полуницею', 'dessert', 'pavlova'],
  ['Panna cotta de morango', 'dessert', 'mousse'],
  ['Mousse de chocolate', 'dessert', 'mousse'],
  ['Chocolate mousse cake', 'cake', 'chocolate'],
  ['Панакота', 'dessert', 'mousse'],
  ['Lemon cupcakes', 'dessert', 'dessert'],
  // Nothing to go by, or only something that looks like a word we know.
  ['Birthday cake for Marta', 'cake', 'cake'],
  ['Торт на день народження', 'cake', 'cake'],
  ['Éclairs', 'dessert', 'dessert'],
  ['Melon cake', 'cake', 'cake'],
  ['', 'cheesecake', 'cheesecake'],
];

const ingredients: [string, IngredientDrawingName][] = [
  ['Flour T55 1 kg', 'flour'],
  ['Farinha T55 1 kg', 'flour'],
  ['Farinha com fermento', 'flour'],
  ['Борошно пшеничне в/ґ', 'flour'],
  ['Мука высший сорт', 'flour'],
  ['Maizena 400 g', 'flour'],
  ['White sugar 1 kg', 'sugar'],
  ['Icing sugar', 'sugar'],
  ['Açúcar em pó RAR', 'sugar'],
  ['Цукрова пудра', 'sugar'],
  ['Сахар тростниковый', 'sugar'],
  ['Unsalted butter 250 g', 'butter'],
  ['Manteiga com sal Mimosa', 'butter'],
  ['Масло вершкове 82%', 'butter'],
  ['Масло сливочное', 'butter'],
  ['Eggs M · dozen', 'eggs'],
  ['Caixa de ovos (12)', 'eggs'],
  ['Яйця С1', 'eggs'],
  ['Яйцо куриное', 'eggs'],
  ['Яєчні білки', 'eggs'],
  ['Eggnog', 'jar'],
  ['Whole milk 1 L', 'milk'],
  ['Buttermilk', 'milk'],
  ['Leite condensado Nestlé', 'milk'],
  ['Молоко 2,5%', 'milk'],
  ['Сгущёнка', 'milk'],
  ['Сгущёнка варёная', 'caramel'],
  ['Whipping cream 33% 500 ml', 'cream'],
  ['Natas para bater 35%', 'cream'],
  ['Creme de leite', 'cream'],
  ['Вершки 33%', 'cream'],
  ['Сливки «Молочные»', 'cream'],
  ['Сметана 20%', 'cream'],
  ['Cream cheese Philadelphia 300 g', 'creamCheese'],
  ['Queijo creme', 'creamCheese'],
  ['Крем-сир Hochland', 'creamCheese'],
  ['Сливочный сыр', 'creamCheese'],
  ['Творог 9%', 'creamCheese'],
  ['Mascarpone Galbani 500 g', 'mascarpone'],
  ['Маскарпоне', 'mascarpone'],
  ['Greek yoghurt', 'yoghurt'],
  ['Iogurte de morango', 'yoghurt'],
  ['Йогурт', 'yoghurt'],
  ['Dark chocolate 70%', 'chocolate'],
  ['Milk chocolate Callebaut 2,5 kg', 'chocolate'],
  ['Chocolate de leite', 'chocolate'],
  ['Молочний шоколад', 'chocolate'],
  ['Cocoa powder', 'cocoa'],
  ['Cacau em pó Valor', 'cocoa'],
  ['Какао-порошок', 'cocoa'],
  ['Café solúvel', 'coffee'],
  ['Кава мелена', 'coffee'],
  ['Кофе', 'coffee'],
  ['Vanilla extract', 'vanilla'],
  ['Açúcar baunilhado', 'vanilla'],
  ['Ванільний цукор', 'vanilla'],
  ['Honey', 'honey'],
  ['Mel do Gerês', 'honey'],
  ['Мёд липовый', 'honey'],
  ['Xarope de glucose', 'honey'],
  ['Caramel sauce', 'caramel'],
  ['Caramelised walnuts', 'walnut'],
  ['Doce de leite', 'caramel'],
  ['Sea salt', 'salt'],
  ['Flor de sal', 'salt'],
  ['Сіль', 'salt'],
  ['Baking powder Royal', 'bakingPowder'],
  ['Fermento de padeiro', 'bakingPowder'],
  ['Дріжджі сухі', 'bakingPowder'],
  ['Разрыхлитель', 'bakingPowder'],
  ['Лимонная кислота', 'bakingPowder'],
  ['Digestive biscuits', 'biscuits'],
  ['Bolacha Maria 800 g', 'biscuits'],
  ['Печиво з какао', 'biscuits'],
  ['Савоярди', 'biscuits'],
  ['Gelatine sheets', 'gelatine'],
  ['Gelatina em folhas', 'gelatine'],
  ['Желатин', 'gelatine'],
  ['Sunflower oil', 'oil'],
  ['Azeite', 'oil'],
  ['Олія соняшникова', 'oil'],
  ['Масло подсолнечное 1 л', 'oil'],
  ['Lemons', 'lemon'],
  ['Limão', 'lemon'],
  ['Цедра лимона', 'lemon'],
  ['Laranja do Algarve', 'orange'],
  ['Апельсин', 'orange'],
  ['Morangos', 'strawberry'],
  ['Полуниця свіжа', 'strawberry'],
  ['Frozen raspberries', 'raspberry'],
  ['Frutos vermelhos congelados', 'raspberry'],
  ['Малина', 'raspberry'],
  ['Mirtilos', 'blueberry'],
  ['Лохина', 'blueberry'],
  ['Черника', 'blueberry'],
  ['Cereja', 'cherry'],
  ['Черешня', 'cherry'],
  ['Banana', 'banana'],
  ['Банани', 'banana'],
  ['Maçã reineta', 'apple'],
  ['Яблука', 'apple'],
  ['Pineapple', 'jar'],
  ['Coconut milk', 'coconut'],
  ['Leite de coco', 'coconut'],
  ['Кокосова стружка', 'coconut'],
  ['Almond flour', 'almond'],
  ['Farinha de amêndoa', 'almond'],
  ['Мигдальне борошно', 'almond'],
  ['Миндаль', 'almond'],
  ['Avelãs', 'hazelnut'],
  ['Фундук', 'hazelnut'],
  ['Nozes', 'walnut'],
  ['Волоські горіхи', 'walnut'],
  ['Грецкий орех', 'walnut'],
  ['Creme de pistácio', 'pistachio'],
  ['Фісташкова паста', 'pistachio'],
  ['Canela em pau', 'cinnamon'],
  ['Кориця', 'cinnamon'],
  ['Noz-moscada', 'cinnamon'],
  ['Cake box 25 cm', 'box'],
  ['Caixa para bolo 30x30', 'box'],
  ['Коробка для торта', 'box'],
  ['Papel vegetal', 'box'],
  ['Peanut butter', 'jar'],
  ['Manteiga de amendoim', 'jar'],
  ['Мак', 'jar'],
  ['', 'jar'],
];

describe('cakeDrawing', () => {
  it.each(cakes)('%s (%s) is drawn as %s', (name, type, drawing) => expect(cakeDrawing({ name, type })).toBe(drawing));
});

describe('ingredientDrawing', () => {
  it.each(ingredients)('%s is drawn as %s', (name, drawing) => expect(ingredientDrawing({ name })).toBe(drawing));
  it('finds a name typed with composed or separate accents', () => {
    expect(ingredientDrawing({ name: 'Йогурт'.normalize('NFD') })).toBe('yoghurt');
    expect(ingredientDrawing({ name: 'Maçã'.normalize('NFD') })).toBe('apple');
  });
});

describe('the drawings', () => {
  const all = { ...CAKES, ...INGREDIENTS };
  const every = [...Object.values(CAKES), ...Object.values(INGREDIENTS)];
  const files = import.meta.glob<string>('../../src/drawings/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

  it('can each be reached by a name', () => {
    expect(new Set(cakes.map(([, , drawing]) => drawing)).size).toBe(Object.keys(CAKES).length);
    expect(new Set(ingredients.map(([, drawing]) => drawing)).size).toBe(Object.keys(INGREDIENTS).length);
    expect(Object.keys(all).length).toBeGreaterThan(50);
  });

  it('have no ids to clash, no text, nothing from elsewhere, and only real numbers', () => {
    for (const draw of every) {
      const svg = renderToStaticMarkup(draw());
      expect(svg).not.toMatch(/\sid=|url\(|href|<text|<image|NaN|undefined|Infinity/);
    }
  });

  it('take their colours from the palette only', () => {
    const outside = Object.entries(files).filter(([path, text]) => !path.endsWith('palette.ts') && /#[0-9a-f]{3,8}\b/i.test(text));
    expect(outside.map(([path]) => path)).toEqual([]);
  });

  it('stand on tints that are in the token file', () => {
    const tokens = readFileSync('src/ui/tokens.css', 'utf8');
    for (const tint of [...Object.values(CAKE_TINTS), ...Object.values(INGREDIENT_TINTS)]) expect(tokens).toContain(`--tint-${tint}:`);
    expect(cakeTint({ name: 'Basque', type: 'cheesecake' })).toBe('var(--tint-apricot)');
    expect(ingredientTint({ name: 'Eggs' })).toBe('var(--tint-butter)');
  });
});
