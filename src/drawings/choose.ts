import { plain } from '../domain/search';
import type { CakeType } from '../domain/types';
import type { CakeDrawingName } from './cakes';
import type { IngredientDrawingName } from './ingredients';
import { CAKE_TINTS, INGREDIENT_TINTS } from './tints';
import { ingredientWords, cakeWords } from './words';

/*
 * Which drawing belongs to a name. A wrong drawing is worse than the standard one, so a name that
 * could mean two things gets the standard one.
 */

/** Where in a name something is mentioned first, or -1. */
type Find = (words: readonly string[]) => number;

/** The little words inside a phrase: "bolo de bolacha", "cream of tartar", "торт з печива". */
const LINKS = new Set(['de', 'do', 'da', 'dos', 'das', 'of', 'з', 'із', 'зі', 'из'].map(plain));

/**
 * Finds any of these, separated by commas. Each is a word or a phrase: its words in this order, with
 * at most a "de" or the like between them, so "tarte de natas" is not in "tarte de maçã com natas".
 * `choc*` is every word that begins with it; without the star it is the whole word, so "egg" is not
 * in "eggnog". `масл* & подсолн*` are two words in any order, with anything between: Russian and
 * Ukrainian move them around. Capitals and accents don't matter, also й and и, ї and і, ё and е.
 */
function find(list: string): Find {
  const phraseOf = (text: string) => plain(text).split(/\s+/).map((word) => (
    word.endsWith('*')
      ? (seen: string) => seen.startsWith(word.slice(0, -1))
      : (seen: string) => seen === word
  ));
  /** Each is one phrase, or several that must all be there. */
  const wanted = list.split(',').map((one) => one.split('&').map(phraseOf));
  const startsAt = (words: readonly string[], phrase: ReturnType<typeof phraseOf>, start: number) => {
    let at = start;
    return phrase.every((fits, i) => {
      if (i > 0) while (LINKS.has(words[at] ?? '') && !fits(words[at]!)) at += 1;
      const word = words[at];
      at += 1;
      return word !== undefined && fits(word);
    });
  };
  return (words) => {
    let first = -1;
    for (const phrases of wanted) {
      const places = phrases.map((phrase) => words.findIndex((_, start) => startsAt(words, phrase, start)));
      const place = places.includes(-1) ? -1 : Math.min(...places);
      if (place !== -1 && (first === -1 || place < first)) first = place;
    }
    return first;
  };
}

type Rules<Drawing> = readonly (readonly [Drawing, Find])[];

/** The first rule that fits. */
const firstOf = <Drawing>(rules: Rules<Drawing>, words: readonly string[]): Drawing | undefined =>
  rules.find(([, fits]) => fits(words) !== -1)?.[0];

/** What the name mentions first: "laranja e chocolate" is an orange cake, with chocolate. */
function mentionedFirst<Drawing>(rules: Rules<Drawing>, words: readonly string[]): Drawing | undefined {
  let best: Drawing | undefined;
  let place = Infinity;
  for (const [drawing, fits] of rules) {
    const at = fits(words);
    if (at !== -1 && at < place) [best, place] = [drawing, at];
  }
  return best;
}

// Cakes

const CHEESECAKE = find('cheesecake*, cheese cake*, tarte queijo, tarte fria queijo, чизкейк*, чізкейк*, сирник');
const CAKE = find('cake*, bolo*, торт*, tarte*');
const TART = find('tart, tarts, tarte*, tartelet*, tartlet*, тарт, тарти, тарты, тартал*');

const PISTACHIO = find('pistach*, pistac*, фісташ*, фисташ*');
const LEMON = find('lemon, lemons, lemony, limao, limoes, lime, limes, lima, limas, лимон*, лайм*');
const ORANGE = find('orange*, laranja*, tangerin*, clementin*, mandarin*, апельсин*, помаранч*, мандарин*');
const PASSION = find('passion fruit*, passionfruit*, maracuja*, маракуй*, маракує*');
const CARAMEL = find('caramel, caramels, caramelo*, карамел*, toffee, doce leite, dulce leche, baba camelo, butterscotch, snickers, снікерс*, сникерс*, згущ*, сгущ*');
const COCONUT = find('coconut*, coco, кокос*, raffaello, рафаел*, раффаэл*, рафаэл*');
const COFFEE = find('coffee*, cafe, espresso*, mocha, moka, cappuccino*, кава, кавов*, кофе, кофейн*, капучин*');
const CHOCOLATE = find('choc*, cacau, cacao, cocoa, brigadeiro*, sacher*, шоколад*, какао, трюфел*, truffle*, trufa*, захер*, прага, празьк*, пражск*, спартак, чорн* принц*, черн* принц*, opera, опера, ferrero*, ферреро, kinder*, кіндер*, киндер*, nutella, нутелла');
const HONEY = find('medovik*, medivnyk*, медов*, медівник*, медовик*, рижик, рыжик, honey, mel, мед, меду, меда');
const STRAWBERRY = find('strawberr*, morango*, полуни*, клубни*, суни*, земляни*');
const RASPBERRY = find('raspberr*, framboesa*, малин*');
const CHERRY = find('cherr*, cereja*, ginja*, вишн*, вишен*, черешн*, черешен*');
const BLUEBERRY = find('blueberr*, mirtilo*, чорниц*, чорнич*, черник*, черничн*, лохин*, голуби*');
const BERRIES = find('berry, berries, frutos vermelhos, frutos silvestres, frutos bosque, forest fruit*, ягод*, ягід*');
const OTHER_BERRY = find('смородин*, currant*, amora*, blackberr*, ожин*, ежеви*');
const NUT = find('nut, nuts, noz, nozes, walnut*, pecan*, amendoa*, almond*, avela*, hazelnut*, горіх*, орех*, мигдал*, миндал*, фундук*');
const APPLE = find('apple*, maca, macas, яблу*, яблок*, яблоч*, шарлотк*, strudel*, штрудел*, tatin');

const BASQUE = find('basque*, basca, basco, san sebastian, баск*, сан себастьян*, сан себастян*');
const BURNT = find('burnt, queimad*');
const PLAIN = find('plain, classic*, new york, ny, nova iorque, vanilla, baunilha, simples, tradicional, класичн*, классич*, нью йорк*, ваніл*, ванил*');

const CHEESECAKES: Rules<CakeDrawingName> = [
  ['pistachio', PISTACHIO],
  ['lemonCheesecake', LEMON],
  ['orangeCheesecake', ORANGE],
  ['passionCheesecake', PASSION],
  ['caramelCheesecake', CARAMEL],
  ['caramelCheesecake', find('lotus, biscoff, лотус')],
  ['coconutCheesecake', COCONUT],
  ['coffeeCheesecake', COFFEE],
  ['coffeeCheesecake', find('tiramis*, тірамісу, тирамису')],
  ['chocolateCheesecake', CHOCOLATE],
  ['honeyCheesecake', HONEY],
  ['strawberryCheesecake', STRAWBERRY],
  ['raspberryCheesecake', RASPBERRY],
  ['berryCheesecake', CHERRY],
  ['berryCheesecake', BLUEBERRY],
  ['berryCheesecake', BERRIES],
  ['berryCheesecake', OTHER_BERRY],
];

function cheesecakeDrawing(words: readonly string[]): CakeDrawingName {
  if (BASQUE(words) !== -1 || BURNT(words) !== -1) return 'basque';
  const flavour = mentionedFirst(CHEESECAKES, words);
  const kinds = [STRAWBERRY, RASPBERRY, CHERRY, BLUEBERRY, BERRIES, OTHER_BERRY].filter((fits) => fits(words) !== -1);
  if (kinds.length > 1 && (flavour === 'strawberryCheesecake' || flavour === 'raspberryCheesecake')) return 'berryCheesecake';
  return flavour ?? (PLAIN(words) === -1 ? 'cheesecake' : 'plainCheesecake');
}

const GLASS = find('panna cotta*, pannacotta*, panacota*, панна кота, панна котта, панакота, паннакотта, mousse*, мус, мусс, trifle*, трайфл*, verrine*, serradura, natas ceu, baba camelo');
const IN_A_GLASS: Rules<CakeDrawingName> = [
  ['chocolateMousse', CHOCOLATE],
  ['caramelMousse', CARAMEL],
  ['passionMousse', PASSION],
  ['coffeeMousse', COFFEE],
  ['berryMousse', STRAWBERRY],
  ['berryMousse', RASPBERRY],
  ['berryMousse', BLUEBERRY],
  ['berryMousse', BERRIES],
];

const CUPCAKE = find('cupcake*, cup cake*, muffin*, queque*, капкейк*, мафін*, маффин*');
/** Small things that no drawing of a cake is like, whatever their flavour. */
const SMALL = find('cookie*, macaron*, eclair*, эклер*, еклер*, cake pop*, кейк попс*, donut*, doughnut*, profiterole*, croissant*, gelado*, sorvete*, ice cream*, морозив*, морожен*, трубочк*, картошка, queijada*, semifrio*, bavaroise*, quindi*');
const SMALL_UNLESS_CAKE = find('salame*, brigadeiros, beijinho*, горішк*, орешк*');

const PASTEL_DE_NATA = find('pastel nata*, pasteis nata*, pastel belem, pasteis belem, custard tart*, egg tart*');
const TARTE_DE_NATA = find('tarte nata*, tartes nata*');
const PUDIM = find('pudim*, pudins, flan, flans, creme caramel, creme brulee, leite creme, крем брюле, крем карамель');

/** What is known by its shape or its own name, before its flavour. */
const KNOWN: Rules<CakeDrawingName> = [
  ['tiramisu', find('tiramis*, тірамісу, тирамису')],
  ['roll', find('torta, tortas, swiss roll*, roulade*, rocambole*, bolo rolo*, рулет*')],
  ['pavlova', find('pavlova*, павлов*')],
  ['brownie', find('brownie*, брауні*, брауни*')],
  ['napoleon', find('napoleon*, napoleao, наполеон*, millefeuille*, mille feuille*, mil folhas, мільфей*, мильфей*')],
];
const KNOWN_CAKES: Rules<CakeDrawingName> = [
  ['biscuitCake', find('bolo bolacha*, tarte bolacha*, bolo biscoito*, biscuit cake*, торт печива, торт печенья')],
  ['redVelvet', find('red velvet, veludo vermelho, червон* оксамит*, красн* бархат*, ред вельвет')],
  ['carrot', find('carrot*, cenoura*, cenoira*, моркв*, морков*')],
  ['basque', BASQUE],
];

const FLAVOURS: Rules<CakeDrawingName> = [
  ['pistachio', PISTACHIO],
  ['lemon', LEMON],
  ['orange', ORANGE],
  ['caramel', CARAMEL],
  ['coconut', COCONUT],
  ['chocolate', CHOCOLATE],
  ['strawberry', STRAWBERRY],
  ['strawberry', find('victoria sponge, victoria sandwich')],
  ['raspberryCake', RASPBERRY],
  ['nut', NUT],
  ['apple', APPLE],
];

/** The drawing for a cake: from words in its name, otherwise from its type. */
export const cakeDrawing = once(({ name, type }: { name: string; type: CakeType }): CakeDrawingName => {
  const words = cakeWords(name);
  const has = (fits: Find) => fits(words) !== -1;
  if (type === 'cheesecake' || has(CHEESECAKE)) return cheesecakeDrawing(words);

  if (has(CUPCAKE)) return 'dessert';
  if (has(SMALL) || (has(SMALL_UNLESS_CAKE) && !has(CAKE))) return type;
  const known = firstOf(KNOWN, words);
  if (known) return known;
  // A mousse cake is a cake; a mousse is in a glass.
  if (has(GLASS) && !has(CAKE)) return mentionedFirst(IN_A_GLASS, words) ?? 'mousse';
  if (has(PASTEL_DE_NATA) && !has(CAKE)) return 'custardTart';
  if (has(PUDIM) && !has(CAKE)) return has(CHOCOLATE) ? 'chocolateMousse' : 'pudim';
  const flavour = mentionedFirst(FLAVOURS, words);
  if (has(TARTE_DE_NATA) && !flavour) return 'custardTart';
  // Bolo de mel da Madeira is a dark spice cake, not a medovik.
  if (has(HONEY) && !words.includes('madeira')) return 'honey';
  const cake = firstOf(KNOWN_CAKES, words);
  if (cake) return cake;
  if (has(CHOCOLATE) && [STRAWBERRY, RASPBERRY, CHERRY, BERRIES].some(has)) return 'chocolateRaspberry';
  if (has(BLACK_FOREST)) return 'chocolateRaspberry';

  const fruit = flavour === 'strawberry' || flavour === 'raspberryCake'
    || (!flavour && [BERRIES, BLUEBERRY, FRUIT].some(has));
  if (has(TART) && fruit) return 'fruitTart';
  return flavour ?? (has(MERINGUE) ? 'pavlova' : has(BERRIES) ? 'strawberry' : type);
}, ({ name, type }) => `${type} ${name}`);

const BLACK_FOREST = find('black forest, floresta negra, чорн* ліс, черн* лес, пян* вишн*');
const FRUIT = find('fruit*, fruta*, фрукт*, kiwi*, ківі, киви');
const MERINGUE = find('meringue*, merengue*, suspiro*, меренг*, безе');

// Ingredients

const INGREDIENTS: Rules<IngredientDrawingName> = ([
  // Names that contain the name of something else.
  ['jar', 'ice cream*, gelado*, sorvete*, морозив*, морожен*, creme pasteleiro, pastry cream, ovos moles, doce ovos, vinagre*, vinegar*, оцет, уксус*, licor*, liqueur*, corante*, food colo*, барвник*, краситель*, cashew*, caju, кешью, macadamia*, макадам*, кедров*, pine nut*'],
  ['bakingPowder', 'cream tartar, creme tartaro, cremor*, citric*, acido citrico, лимонн* & кислот*'],
  ['peanut', 'peanut*, amendoim, amendoins, арахіс*, арахис*'],
  ['box', 'manga pasteleir*, mangas pasteleir*, saco manga'],
  ['pastry', 'massa & folhada*, massa quebrada*, massa areada*, massa filo, pastry, shortcrust, filo, phyllo, тісто, тесто'],
  ['bakingPaper', 'baking paper, parchment, greaseproof, papel vegetal, papel manteiga, papel forno, papel aluminio, folha aluminio, pelicula*, cling film, foil, пергамент*, плівк*, пленк*, фольг*'],
  ['sprinkles', 'sprinkle*, granulado colorido, granulado chocolate, perolas acucar, sugar pearl*, confeti*, confetti*, decoracao, decoracoes, vela, velas, candle*, topper*, topo, topos, посипк*, посыпк*, свічк*, свечк*, свечи, топер*, топпер*'],
  ['yoghurt', 'yogurt*, yoghurt*, iogurte*, iorgurte*, йогурт*, skyr'],
  ['jam', 'jam, jams, compota*, geleia*, marmelada*, marmalade*, джем*, варення, варенье, варенья, повидл*, конфітюр*, конфитюр*'],
  ['biscuits', 'biscuit*, bolacha*, biscoito*, cookie*, oreo*, digestive*, graham*, ladyfinger*, lady finger*, savoiardi, palito*, lotus, biscoff, speculoos, печив*, печень*, савоярд*, крекер*, cracker*'],
  ['mascarpone', 'mascarp*, маскарп*'],
  ['sourCream', 'sour cream, creme fraiche, natas azedas, nata azeda, creme azedo, сметан*'],
  ['creamCheese', 'cheese*, queijo*, philadelphia, ricotta*, ricota*, quark, requeijao, сир, сиру, сыр, сыра, крем чиз, кремчиз, творог*, творож*, рікот*, рикот*, філадельф*, филадельф*'],
  ['chocolate', 'choc*, шоколад*, nutella, нутелла'],
  ['cocoa', 'cocoa, cacau, cacao, какао'],
  ['caramel', 'caramel, caramels, caramelo*, toffee*, butterscotch, leite condensado cozido, doce leite, dulce leche, карамель, карамелі, карамели, карамельн*, згущ* & варен*, сгущ* & варен*'],
  ['condensedMilk', 'condensado, condensed, evaporated milk, leite evaporado, згущ*, сгущ*'],
  ['sugar', 'acucar coco, coconut sugar, кокос* & цукор, кокос* & сахар'],
  ['coconut', 'coconut*, coco, кокос*'],
  ['pistachio', 'pistach*, pistac*, фісташ*, фисташ*'],
  ['almond', 'almond*, amendoa*, macapao, marzipan*, марципан*, мигдал*, миндал*'],
  ['hazelnut', 'hazelnut*, avela*, фундук*, лісов* & горіх*, лесн* & орех*'],
  ['cinnamon', 'cinnamon*, canela*, кориц*, spice*, especiaria*, спеції, спецій, специи, специй, прянощ*, прянос*, nutmeg, moscada, мускатн*, ginger*, gengibre, імбир*, имбир*, cardamom*, кардамон*, clove*, cravinho*, cravo*, гвоздик*, anis*, erva doce, аніс*, анис*, бадьян*'],
  ['walnut', 'walnut*, noz, nozes, pecan*, горіх*, орех*'],
  ['vanilla', 'vanil*, baunilha*, ваніл*, ванил*'],
  ['honey', 'honey, mel, melaco, мед, меду, меда'],
  ['coffee', 'coffee*, cafe, espresso*, nescafe, кава, кави, каву, кавов*, кофе, кофейн*, еспресо, эспрессо'],
  ['gelatine', 'gelatin*, желатин*, agar*, агар*, pectin*, пектин*'],
  // "Масло" is butter, unless it says which plant it comes from.
  ['oil', 'oil, oils, oleo*, azeite*, олія, олії, олію, масл* & подсолн*, масл* & растит*, масл* & оливк*, масл* & соняшн*, масл* & рослин*'],
  ['butter', 'butter, manteiga*, margarin*, маргарин*, ghee, becel, vaqueiro, creme vegetal, масло, масла'],
  ['passionFruit', 'passion fruit*, passionfruit*, maracuja*, маракуй*, маракує*'],
  ['mango', 'mango*, manga, mangas, манго'],
  ['peach', 'peach*, pessego*, nectarin*, персик*, нектарин*'],
  ['strawberry', 'strawberr*, morango*, полуни*, клубни*, суни*, земляни*'],
  ['raspberry', 'raspberr*, framboesa*, малин*'],
  ['blackberry', 'blackberr*, amora*, ожин*, ежевик*'],
  ['blueberry', 'blueberr*, bilberr*, mirtilo*, чорниц*, черник*, лохин*, голубик*'],
  ['cherry', 'cherr*, cereja*, вишн*, вишен*, черешн*, черешен*'],
  ['raspberry', 'berry, berries, frutos vermelhos, frutos silvestres, frutos bosque, ягод*, ягід*'],
  ['banana', 'banana*, банан*'],
  ['apple', 'apple*, maca, macas, яблу*, яблок*, яблоч*'],
  ['lemon', 'lemon, lemons, limao, limoes, lime, limes, lima, limas, лимон*, лайм*'],
  ['orange', 'orange*, laranja*, tangerin*, mandarin*, clementin*, апельсин*, помаранч*, мандарин*'],
  ['eggs', 'egg, eggs, yolk*, ovo, ovos, gema, gemas, clara, claras, яйц*, яєц*, яєчн*, яичн*, білок, білки, белок, белки, жовток, жовтки, желток, желтки'],
  ['flour', 'flour*, farinha*, борошн*, мука, муки, муку, starch*, cornflour, cornstarch, amido, maizena, крохмал*, semolina, semola, манк*, манна'],
  ['bakingPowder', 'baking powder, baking soda, bicarbonat*, fermento*, yeast*, levedura*, розпушувач*, разрыхлител*, дріждж*, дрожж*, сода, соды, соди'],
  ['salt', 'salt, sal, сіль, солі, соль, соли'],
  ['sugar', 'sugar*, acucar*, цукор, цукр*, сахар*, icing, пудра, sweetener*, adocante*, sacarina*, saccharin*, xilitol*, xylitol*, eritritol*, erythritol*, подсласт*, підсолодж*, stevia, стевія, стевия'],
  ['honey', 'syrup*, xarope*, сироп*, glucose, глюкоз*, agave'],
  ['cream', 'cream, creams, creme, cremes, nata, natas, chantilly, вершк*, сливки, сливок, сливочн*'],
  ['milk', 'milk, leite, buttermilk, leitelho, kefir*, кефір*, кефир*, молок*, молоч*, маслянка, пахта'],
  ['box', 'box*, caixa*, cartao, packag*, embalage*, ribbon*, fita*, laco, lacos, bag, bags, saco*, paper, papel, board*, label*, sticker*, etiqueta*, коробк*, коробок, коробоч*, упаков*, пакован*, пакет*, стрічк*, лент*, підложк*, подложк*, підкладк*'],
] satisfies readonly [IngredientDrawingName, string][]).map(([drawing, words]) => [drawing, find(words)] as const);

/** The drawing for an ingredient: from words in its name, otherwise a jar. */
export const ingredientDrawing = once(({ name }: { name: string }): IngredientDrawingName => {
  const words = ingredientWords(name);
  // "Doce de morango" is jam; "batata doce" is not, and these three have drawings of their own.
  if (words[0] === 'doce' && words.length > 1 && !['leite', 'ovos', 'coco'].some((word) => words.includes(word))) return 'jam';
  return firstOf(INGREDIENTS, words) ?? 'jar';
}, ({ name }) => name);

/** The colour behind a cake, as a token: `var(--tint-…)`. */
export const cakeTint = (cake: { name: string; type: CakeType }): string => `var(--tint-${CAKE_TINTS[cakeDrawing(cake)]})`;

/** The colour behind an ingredient, as a token: `var(--tint-…)`. */
export const ingredientTint = (ingredient: { name: string }): string => `var(--tint-${INGREDIENT_TINTS[ingredientDrawing(ingredient)]})`;

/** Remembers the answers, since a list asks for the same names again with every change. */
function once<Item, Answer>(choose: (item: Item) => Answer, key: (item: Item) => string): (item: Item) => Answer {
  const known = new Map<string, Answer>();
  return (item) => {
    const id = key(item);
    let answer = known.get(id);
    if (answer === undefined) {
      answer = choose(item);
      // While she types a new name, every letter is another one.
      if (known.size >= 500) known.clear();
      known.set(id, answer);
    }
    return answer;
  };
}
