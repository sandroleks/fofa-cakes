import { plain } from '../domain/search';
import type { CakeType } from '../domain/types';
import type { CakeDrawingName } from './cakes';
import type { IngredientDrawingName } from './ingredients';
import { CAKE_TINTS, INGREDIENT_TINTS } from './tints';

/**
 * What to look for in a name, separated by commas. Each is a word, or several that must all be
 * there in any order. `choc*` is every word that begins with it; without the star it is the whole
 * word, so "egg" is not in "eggnog". Capitals and accents don't matter, also й and и, ї and і, ё and е.
 */
type Words = string;
type Test = (words: readonly string[]) => boolean;
type Part = { start: string } | { whole: string };

/** The words of a name. "п’яна" stays one word. */
const wordsOf = (name: string): string[] => plain(name).replace(/['’ʼ`]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function has(list: Words): Test {
  const wanted = list.split(',').map((one) => plain(one).split(/\s+/).map((word): Part => (
    word.endsWith('*') ? { start: word.slice(0, -1) } : { whole: word }
  )));
  return (words) => wanted.some((all) => all.every((one) => (
    words.some((word) => ('start' in one ? word.startsWith(one.start) : word === one.whole))
  )));
}

const both = (a: Test, b: Test): Test => (words) => a(words) && b(words);
const butNot = (a: Test, b: Test): Test => (words) => a(words) && !b(words);

const CHEESECAKE = has('cheesecake*, cheese cake*, tarte queijo, чизкейк*, чізкейк*, сирник*');
const CHOCOLATE = has('choc*, cacau, cacao, cocoa, brigadeiro*, sacher*, шоколад*, какао, трюфел*, truffle*, trufa*, захер*, прага, празьк*, пражск*, спартак');
const STRAWBERRY = has('strawberr*, morango*, полуни*, клубни*, суни*, земляни*');
const BERRY = has('raspberr*, framboesa*, малин*, blueberr*, mirtilo*, чорни*, черни*, лохин*, голуби*, cherr*, cereja*, ginja*, вишн*, вишен*, черешн*, berry, berries, frutos vermelhos, frutos silvestres, ягод*, ягід*, смородин*, currant*, amora*, blackberr*, ожин*, ежеви*');
const ANY_BERRY: Test = (words) => STRAWBERRY(words) || BERRY(words);

/** The first that fits wins, so the more particular one stands before the more general. */
const CAKES: readonly (readonly [CakeDrawingName, Test])[] = [
  ['tiramisu', has('tiramis*, тірамісу, тирамису')],
  ['pavlova', has('pavlova*, павлов*, meringue*, merengue*, suspiro*, меренг*, безе')],
  ['brownie', has('brownie*, брауні*, брауни*')],
  ['napoleon', has('napoleon*, napoleao, наполеон*, millefeuille*, mille feuille*, mil folhas, мільфей*, мильфей*')],
  ['honey', has('medovik*, medivnyk*, медов*, медівник*, медовик*, honey, mel, мед, меду')],
  ['redVelvet', has('red velvet, veludo vermelho, червон* оксамит*, красн* бархат*, ред вельвет')],
  ['carrot', has('carrot*, cenoura*, моркв*, морков*')],
  // A mousse cake is a cake; a mousse is in a glass.
  ['mousse', butNot(
    has('panna cotta*, pannacotta*, panacota*, панна кота, панна котта, панакота, паннакотта, mousse*, мус, мусс, trifle*, трайфл*, verrine*'),
    has('cake*, cheesecake*, bolo*, торт*, чизкейк*, чізкейк*'),
  )],
  ['dessert', has('cupcake*, cup cake*, muffin*, queque*, капкейк*, мафін*, маффин*')],
  ['basque', has('basque*, basca, basco, san sebastian, burnt, queimad*, баск*, сан себастьян*, сан себастян*')],
  ['chocolateRaspberry', both(CHOCOLATE, ANY_BERRY)],
  ['pistachio', has('pistach*, pistac*, фісташ*, фисташ*')],
  ['chocolateRaspberry', has('black forest, floresta negra, чорн* ліс, черн* лес, пян* вишн*')],
  ['lemon', has('lemon*, limao, limoes, lime, lima, лимон*, лайм*')],
  ['caramel', has('caramel*, карамел*, toffee, doce leite, dulce leche, butterscotch, снікерс*, сникерс*, snickers, згущ*, сгущ*')],
  ['coconut', has('coconut*, coco, кокос*, raffaello, рафаел*, раффаэл*, рафаэл*')],
  ['chocolate', CHOCOLATE],
];

const CAKES_AFTER_BERRIES: readonly (readonly [CakeDrawingName, Test])[] = [
  ['fruitTart', butNot(has('tart, tarts, tarte*, tartelet*, tartlet*, тарт, тарти, тарты, тартал*'), CHEESECAKE)],
  ['strawberry', STRAWBERRY],
  ['strawberry', has('victoria, berry, berries, frutos vermelhos, ягідн*, ягодн*')],
];

const PLAIN = has('plain, classic*, new york, ny, nova iorque, vanilla, baunilha, simples, tradicional, класичн*, классич*, нью йорк*, ваніл*, ванил*');

/** The drawing for a cake: from words in its name, otherwise from its type. */
export function cakeDrawing({ name, type }: { name: string; type: CakeType }): CakeDrawingName {
  const words = wordsOf(name);
  const isCheesecake = type === 'cheesecake' || CHEESECAKE(words);
  const first = (list: typeof CAKES) => list.find(([, fits]) => fits(words))?.[0];
  return first(CAKES)
    ?? (isCheesecake && ANY_BERRY(words) ? 'berryCheesecake' : undefined)
    ?? first(CAKES_AFTER_BERRIES)
    ?? (isCheesecake ? (PLAIN(words) ? 'plainCheesecake' : 'cheesecake') : type);
}

const INGREDIENTS: readonly (readonly [IngredientDrawingName, Words])[] = [
  // Things whose names contain the name of something else.
  ['jar', 'peanut*, amendoim, арахіс*, арахис*'],
  ['bakingPowder', 'cream tartar, creme tartaro, cremor*, citric*, acido citrico, лимонн* кислот*'],
  ['box', 'cake box*, cake board*, baking paper, parchment, papel vegetal, пергамент*'],
  ['yoghurt', 'yogurt*, yoghurt*, iogurte*, йогурт*, skyr'],
  ['biscuits', 'biscuit*, bolacha*, biscoito*, cookie*, oreo*, digestive*, graham*, ladyfinger*, lady finger*, savoiardi, palito*, biscoff, speculoos, печив*, печень*, савоярд*, савоярді, крекер*, cracker*'],
  ['mascarpone', 'mascarp*, маскарп*'],
  ['creamCheese', 'cheese*, queijo*, philadelphia, ricotta*, quark, requeijao, сир, сиру, сыр, сыра, крем чиз, кремчиз, творог*, творож*, рікот*, рикот*, філадельф*, филадельф*'],
  ['chocolate', 'choc*, шоколад*, nutella, нутелла'],
  ['cocoa', 'cocoa, cacau, cacao, какао'],
  ['caramel', 'caramel, caramels, caramelo*, toffee*, butterscotch, doce leite, dulce leche, карамель, карамелі, карамели, карамельн*, згущ* варен*, сгущ* варен*'],
  ['coconut', 'coconut*, coco, кокос*'],
  ['pistachio', 'pistach*, pistac*, фісташ*, фисташ*'],
  ['almond', 'almond*, amendoa*, мигдал*, миндал*'],
  ['hazelnut', 'hazelnut*, avela*, фундук*, лісов* горіх*, лесн* орех*'],
  ['cinnamon', 'cinnamon*, canela*, кориц*, spice*, especiaria*, спеції, спецій, специи, специй, прянощ*, прянос*, nutmeg, moscada, мускатн*, ginger*, gengibre, імбир*, имбир*, cardamom*, кардамон*, clove*, cravinho*, гвоздик*, anis*, аніс*, анис*, бадьян*'],
  ['walnut', 'walnut*, noz, nozes, pecan*, горіх*, орех*'],
  ['vanilla', 'vanil*, baunilha*, ваніл*, ванил*'],
  ['honey', 'honey, mel, мед, меду, меда'],
  ['coffee', 'coffee*, cafe, espresso*, nescafe, кава, кави, каву, кавов*, кофе, кофейн*, еспресо, эспрессо'],
  ['gelatine', 'gelatin*, желатин*, agar*, агар*, pectin*, пектин*'],
  // "Масло" is butter, unless it says which plant it comes from.
  ['oil', 'oil, oils, oleo*, azeite*, олія, олії, олію, масл* подсолн*, масл* растит*, масл* оливк*, масл* соняшн*, масл* рослин*'],
  ['butter', 'butter, manteiga*, margarin*, маргарин*, ghee, масло, масла'],
  ['strawberry', 'strawberr*, morango*, полуни*, клубни*, суни*, земляни*'],
  ['raspberry', 'raspberr*, framboesa*, малин*'],
  ['blueberry', 'blueberr*, bilberr*, mirtilo*, чорниц*, черник*, лохин*, голубик*'],
  ['cherry', 'cherr*, cereja*, ginja*, вишн*, вишен*, черешн*, черешен*'],
  ['raspberry', 'berry, berries, frutos vermelhos, frutos silvestres, ягод*, ягід*'],
  ['banana', 'banana*, банан*'],
  ['apple', 'apple*, maca, macas, яблу*, яблок*, яблоч*'],
  ['lemon', 'lemon*, limao, limoes, lime, limes, lima, лимон*, лайм*'],
  ['orange', 'orange*, laranja*, tangerin*, mandarin*, clementin*, апельсин*, помаранч*, мандарин*'],
  ['eggs', 'egg, eggs, yolk*, ovo, ovos, gema, gemas, clara, claras, яйц*, яєц*, яєчн*, яичн*, білок, білки, белок, белки, жовток, жовтки, желток, желтки'],
  ['flour', 'flour*, farinha*, борошн*, мука, муки, муку, starch*, cornflour, cornstarch, amido, maizena, крохмал*, semolina, semola, манк*, манна'],
  ['bakingPowder', 'baking powder, baking soda, bicarbonat*, fermento*, yeast*, levedura*, розпушувач*, разрыхлител*, дріждж*, дрожж*, сода, соды, соди'],
  ['salt', 'salt, sal, сіль, солі, соль, соли'],
  ['sugar', 'sugar*, acucar*, цукор, цукр*, сахар*, icing, пудра, sweetener*, stevia, стевія, стевия'],
  ['honey', 'syrup*, xarope*, сироп*, glucose, глюкоз*, agave'],
  ['cream', 'cream, creams, creme, cremes, nata, natas, chantilly, вершк*, сливки, сливок, сливочн*, сметан*'],
  ['milk', 'milk, leite, buttermilk, leitelho, kefir*, кефір*, кефир*, молок*, молоч*, згущ*, сгущ*, condensed, маслянка, пахта'],
  ['box', 'box*, caixa*, packag*, embalage*, ribbon*, fita*, bag, bags, saco*, paper, papel, board*, label*, sticker*, etiqueta*, коробк*, коробок, коробоч*, упаков*, пакован*, пакет*, стрічк*, лент*, підложк*, подложк*, підкладк*'],
];
const INGREDIENT_TESTS = INGREDIENTS.map(([drawing, words]) => [drawing, has(words)] as const);

/** The drawing for an ingredient: from words in its name, otherwise a jar. */
export function ingredientDrawing({ name }: { name: string }): IngredientDrawingName {
  const words = wordsOf(name);
  return INGREDIENT_TESTS.find(([, fits]) => fits(words))?.[0] ?? 'jar';
}

/** The colour behind a cake, as a token: `var(--tint-…)`. */
export const cakeTint = (cake: { name: string; type: CakeType }): string => `var(--tint-${CAKE_TINTS[cakeDrawing(cake)]})`;

/** The colour behind an ingredient, as a token: `var(--tint-…)`. */
export const ingredientTint = (ingredient: { name: string }): string => `var(--tint-${INGREDIENT_TINTS[ingredientDrawing(ingredient)]})`;
