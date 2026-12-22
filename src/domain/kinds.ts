// How an ingredient is sold: by weight, by volume or by the piece. Only what is known for sure
// has an answer. For everything else she chooses the unit: that is one tap, and a wrong unit
// makes a thousandfold difference to every cake.
//
// This goes by words of its own, not by the drawings: a drawing may be a good guess.
import { plain } from './search';
import type { Unit } from './types';

export interface Kind {
  by: 'weight' | 'volume' | 'count';
  /** Sold by the kilo or litre everywhere, so that "1" is one of those. */
  staple?: boolean;
}

/** `oat*` is every word that begins with it. Capitals, accents, й and ї don't matter. */
function words(list: string): (word: string) => boolean {
  const whole = new Set<string>();
  const starts: string[] = [];
  for (const one of list.trim().split(/\s+/)) {
    if (one.endsWith('*')) starts.push(plain(one.slice(0, -1)));
    else whole.add(plain(one));
  }
  return (word) => whole.has(word) || starts.some((start) => word.startsWith(start));
}

const FLOUR = words('farinha farinhas flour борошно борошна мука');
const SUGAR = words('acucar sugar цукор цукру сахар');
const WEIGHT = words(`
  manteiga margarina butter margarine маргарин
  chocolate chocolates шоколад cacau cocoa какао
  queijo queijos cheese mascarpone ricotta ricota requeijao маскарпоне сир сыр
  amendoa amendoas avela avelas noz nozes pistacio pistacios amendoim amendoins caju cajus pinhao pinhoes macadamia
  almond almonds hazelnut hazelnuts walnut walnuts pecan pecans pistachio pistachios peanut peanuts cashew cashews
  мигдаль фундук горіх горіхи арахіс фісташки кешью миндаль орех орехи арахис фисташки
`);
const MASLO = words('масло масла');
const FROM_PLANTS = words('соняшн* подсолн* оливк* рослин* растит* кукурудз* кукуруз* лляне льняное кокос*');
const MILK = words('leite milk молоко');
const OIL = words('oleo azeite oil олія');
const WATER = words('agua water вода');
const CREAM = words('natas nata cream вершки сливки buttermilk leitelho');
const SPIRITS = words(`
  rum rhum vodka whisky whiskey brandy conhaque cognac aguardente licor licores liqueur liqueurs gin kirsch amaretto
  baileys cointreau vinho wine champanhe espumante ginja cerveja beer ром горілка водка коньяк віскі виски лікер ликер вино
`);
const SHARP = words('vinagre vinegar оцет уксус sumo suco juice сік сок');

const EGGS = words('ovo ovos egg eggs яйце яйця яєць яйца яиц');
/** Without their shell they are sold by weight or volume. */
const OPENED = words('clara claras gema gemas white whites yolk yolks liquid* pasteuri* moles білок білки жовток жовтки белок белки желток желтки');

/** Counted: nobody weighs them. */
const COUNTED = words(`
  board boards drum drums vela velas candle candles свічка свічки свічок свеча свечи
  topper toppers topo topos топер топери топпер топперы straw straws palhinha palhinhas canudo canudos соломинки
  forminha forminhas
`);
const BOXES = words('caixa caixas caixinha caixinhas box boxes коробка коробки коробок коробочка коробочки');
/** With anything else beside it, a box may be what something comes in: "morangos caixa". */
const FOR_CAKES = words(`
  para p de do for bolo bolos cake cakes cupcake cupcakes muffin muffins macaron macarons doces bento cartao papel kraft branca brancas white
  janela window presente gift grande grandes pequena pequenas large small торт* капкейк* для біла белая
`);
const CASES = words('case cases liner liners');
/** Other things that hold something. A size in their name is how much goes in. */
const HOLDS = words(`
  copo copos taca tacas saco sacos saquinho saquinhos garrafa garrafas forma formas molde moldes frasco frascos boiao boioes
  embalagem embalagens tampa tampas tabuleiro tabuleiros prato pratos base bases cartao cartoes recipiente recipientes
  cup cups glass glasses bag bags bottle bottles mould moulds mold molds tin tins jar jars lid lids tub tubs container containers
  tray trays pan pans bowl bowls plate plates
  стакан* склянк* пакет* пляшк* бутыл* форм* підложк* подложк* контейнер* кришк* крышк* тарілк* тарелк* мішечк* мешоч*
`);

const POWDER = words('po powder powdered dried сух* порошок порошк*');
/**
 * With any of these it is something else, or not certain: "leite de coco" is sold by weight and by
 * volume, "aroma de rum" isn't rum, and "manteiga de amendoim" isn't butter.
 */
const UNSURE = words(`
  coco coconut кокос* condensad* condensed evaporad* evaporated згущ* сгущ* essencia* essence* aroma* extrato* extract* flavour* flavor*
  corante* colour* color* барвник* краситель* barrar spread* pasta paste паста topping* molho* sauce* соус* calda syrup* xarope* сироп*
  creme cremes cracker* capsul* gum gums baba papel paper папір бумага liquid* spray gel nutella rosas rosa rose flor flores flower* moscada nutmeg passas raisin* trufa* truffle* trufas bombom bombons
  bolo bolos cake cakes bolacha* biscoit* biscuit* cookie* gelado* sorvete* ice mousse* iogurt* yogurt* yoghurt* йогурт* doce* geleia* jam compota*
  massa massas macarrao noodle* mistura mix sour azed* fraiche tartar tartaro nido infantil lactea bebida drink* sumol frosting icing buttercream
  baunilhad* vanilla baunilha amido starch* moles sabor com with з с со из із
`);
/** In Portuguese and Ukrainian what it is comes first: "passas ao rum". In English it comes last: "dark rum". */
const LINKS = words('de do da dos das ao a em para p au e y у в на для');

const lettersOf = (name: string) => plain(name).replace(/['’ʼ`]/g, '').split(/[^\p{L}]+/u).filter(Boolean);

/** Cups, boxes, moulds: what is in their name is never how much of them she buys, but for a number of pieces. */
export const holdsThings = (name: string): boolean => {
  const said = lettersOf(name);
  return said.some((word) => HOLDS(word) || COUNTED(word) || BOXES(word) || CASES(word));
};

/** Whole eggs. */
export const inShell = (name: string): boolean => {
  const said = lettersOf(name);
  return said.some(EGGS) && !said.some((word) => OPENED(word) || POWDER(word));
};

/** Null when it isn't certain. */
export function kindOf(name: string): Kind | null {
  const said = lettersOf(name);
  const has = (is: (word: string) => boolean) => said.some(is);
  // "Cake boards" and "caixa para bolo" are certain, whatever they are for.
  const food = has((word) => [FLOUR, SUGAR, WEIGHT, MILK, CREAM].some((is) => is(word)));
  if (!food && has(BOXES) && said.every((word) => BOXES(word) || FOR_CAKES(word))) return { by: 'count' };
  if (food && (has(COUNTED) || has(BOXES))) return null;
  if (has(COUNTED) || (has(CASES) && has(words('cupcake cupcakes cake cakes muffin muffins paper baking')))) return { by: 'count' };
  if (has(HOLDS) || has(BOXES)) return null;
  // "Queijo creme" is a cheese, "creme de leite" is cream, and icing sugar is sugar.
  const text = ` ${said.join(' ')} `;
  const known = text.replace(/ (?:queijo creme|creme de queijo) /, ' queijo ').replace(/ cream cheese /, ' cheese ')
    .replace(/ creme de leite /, ' natas ').replace(/ icing sugar /, ' sugar ').trim().split(' ');
  const is = (one: (word: string) => boolean) => known.some(one);
  /** What it is, and not only what it tastes of. */
  const mainly = (one: (word: string) => boolean) => one(known[0] ?? '') || (!known.some(LINKS) && one(known.at(-1) ?? ''));
  const unsure = is(UNSURE);
  const drink = is(SPIRITS);
  if (inShell(name)) return unsure || food || !(EGGS(known[0] ?? '') || EGGS(known.at(-1) ?? '')) ? null : { by: 'count' };
  if (is(POWDER) && !drink && !unsure) return { by: 'weight', staple: is(SUGAR) };
  if (unsure) return null;

  const oil = is(OIL) || (is(MASLO) && is(FROM_PLANTS));
  const weighed = [is(FLOUR), is(SUGAR), is(WEIGHT), is(MASLO) && !oil].filter(Boolean).length;
  const poured = [is(MILK), oil, is(WATER), is(CREAM)].filter(Boolean).length + Number(drink || is(SHARP));
  const things = [FLOUR, SUGAR, WEIGHT, MASLO, MILK, OIL, WATER, CREAM, SPIRITS, SHARP];
  if (!mainly((word) => things.some((thing) => thing(word)))) return null;
  // Two of the same sort may be a mixture, or a spread: "manteiga de amendoim". Flour of almonds is flour.
  if (weighed > 0 && poured === 0) {
    if (weighed > 1 && !is(FLOUR)) return null;
    return isSpread(known) ? null : { by: 'weight', staple: is(FLOUR) || is(SUGAR) };
  }
  if (poured === 1 && weighed === 0) {
    if (drink || is(SHARP)) return { by: 'volume' };
    return { by: 'volume', staple: is(MILK) || oil || is(WATER) };
  }
  return null;
}

const BUTTER = words('manteiga butter');
const NUTS = words('amendo* avela* noz nozes pistac* caju* almond* hazelnut* walnut* pecan* pistach* peanut* cashew* cacau cocoa');
const isSpread = (said: string[]) => said.some(BUTTER) && said.some(NUTS);

/** The unit an amount can only mean, until she chooses one. Null when it isn't sure. */
export function usualUnit(kind: Kind | null, amount: number | null): Unit | null {
  if (kind === null) return null;
  if (kind.by === 'count') return 'piece';
  if (amount === null || (amount > 1.5 && amount < 30)) return null;
  // "1" of anything else can be one packet or one bottle.
  if (amount === 1 && !kind.staple) return null;
  // "70" on a bottle is 70 cl, so a small number isn't clear there.
  if (kind.by === 'volume') return amount <= 1.5 ? 'L' : amount >= 100 ? 'ml' : null;
  return amount <= 1.5 ? 'kg' : 'g';
}
