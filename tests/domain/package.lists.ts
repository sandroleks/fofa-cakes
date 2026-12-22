// Names as they stand on receipts and packages, from the reviews. For each: what a package must
// be if one is read. "-" must stay empty. Where `must` is false, empty is fine too.
export interface Case { name: string; package: { amount: number; unit: string } | null; must: boolean }

const read = (text: string, must: boolean): Case[] => text.trim().split('\n').map((line) => {
  const [name, amount, unit] = line.split('|').map((part) => part.trim());
  return { name: name!, package: amount === '-' ? null : { amount: Number(amount), unit: unit! }, must };
});

/** Clear, and read before: these must still be filled in. */
export const CLEAR = read(`
Farinha T55 1 kg|1|kg
Ovos M dúzia|12|piece
Manteiga 250g|250|g
Leite 6 x 1 L|6|L
Fermento 5 g|5|g
Масло 82% 200 г|200|g
Natas 200 ml|200|ml
Caixas 25 un|25|piece
Chocolate 70% 200 g|200|g
Flour T55 1 kg|1|kg
Unsalted butter 250g|250|g
Whipping cream 33% 500 ml|500|ml
Leite meio-gordo 1,5L|1.5|L
Leite meio gordo 1L|1|L
Azeite 0.75 l|0.75|L
Óleo 75 cl|750|ml
Leite 1 litro|1|L
Farinha 1 quilo|1|kg
Manteiga 250 gr, sem sal|250|g
Açúcar 1.000 g|1000|g
Açúcar 1.500 kg|1.5|kg
Farinha tipo 65 1 kg|1|kg
Type 00 flour 1 kg|1|kg
Claras 500 g|500|g
Борошно 2 кг|2|kg
Масло 200 г|200|g
Молоко 900 мл|900|ml
Яйця 10 шт|10|piece
Яйця С1 10 шт|10|piece
Sugar 1 KG|1|kg
1kg farinha|1|kg
Caixas para bolo 10 un.|10|piece
12 ovos|12|piece
Farinha 1/2 kg|0.5|kg
Farinha ½ kg|0.5|kg
Farinha 1 1/2 kg|1.5|kg
Farinha 1½kg|1.5|kg
Farinha meio quilo|0.5|kg
Farinha meio kg|0.5|kg
Farinha um quilo e meio|1.5|kg
Leite 1 litro e meio|1.5|L
Eggs M · dozen|12|piece
Ovos L, meia dúzia|6|piece
Ovos 1/2 dúzia|6|piece
Ovos 1 dúzia|12|piece
Ovos dúzia e meia|18|piece
Ovos 2 dúzias|24|piece
2 dúzias de ovos|24|piece
Eggs half a dozen|6|piece
Яйця десяток|10|piece
Яйця 2 десятки|20|piece
Iogurte 4 x 125 g|500|g
Iogurte 4x125g|500|g
Leite 6x1L|6|L
Leite 1L x 6|6|L
Leite 1Lx6|6|L
Manteiga 250g x 2|500|g
Leite 6 un x 1 L|6|L
Leite 1 L × 6 un|6|L
Mascarpone Galbani 500 g|500|g
Cream cheese Philadelphia 300 g|300|g
Pistachio paste 200 g|200|g
White sugar 1 kg|1|kg
Brown sugar 500 g|500|g
Ovos classe M 12un|12|piece
Margarina Vaqueiro 1kg|1|kg
Açúcar em pó RAR 500g|500|g
Leite Mimosa UHT M/G 1 LT|1|L
Leite cond. Nestlé 370G|370|g
Natas p/ bater 35%MG 2X200ML|400|ml
Baking powder 3 x 15g|45|g
Amêndoa laminada 0,125 kg|0.125|kg
Queijo fresco 0.326Kg|0.326|kg
Base cartão 25cm 10 un|10|piece
Дріжджі сухі 11 г х 5|55|g
Цукрова пудра 2х250г|500|g
Rum 70cl|700|ml
Água 1,5L|1.5|L
`, true);

/** The rest of the reviewer's lists. */
export const LISTED = read(`
Farinha Branca de Neve T65 1kg|1|kg
Farinha Espiga p/ bolos 1 KG|1|kg
Leite MG 6x1L|6|L
Manteiga c/sal Milhafre 250 GR|250|g
Queijo creme Philadelphia 300g+50g|-
Ovos cx 30 un|30|piece
Ovos L 1/2 dz|6|piece
Ovos M/L 12|12|piece
Ovos 63/73g 12un|12|piece
Ovos solo M 53/63 g|-
Chocolate culinária Pantagruel 200G 70%cacau|200|g
Fermento Royal 16g x 10 saq|160|g
Fermipan 5saq 11g|55|g
Leite pack6 1L|6|L
Leite 6pack 1L|6|L
Natas 3pk 200ml|600|ml
Iogurte grego 4X115G|460|g
Levedura fresca 2 cubos 25g|-
Essência baunilha Vahiné 20ml|20|ml
Amido Maizena 400g|400|g
Açúcar amarelo Sidul 1 kg|1|kg
Coco ralado 200 grs|200|g
Mel 1kg500|1.5|kg
Limões 1kg|1|kg
Morangos cuvete 500g|500|g
Framboesas 125 g Agrup.|125|g
Farinha s/ glúten Schar 1.000g|1000|g
Azeite Gallo 0,75L|0.75|L
Óleo girassol Fula 1L|1|L
Óleo 5 LT|5|L
Vinagre 500ml|500|ml
Яйця відбірні 10 шт СВ|10|piece
Масло 82,5% 180г|180|g
Молоко 2,5% 900мл|900|ml
Молоко 2.6 900 г|900|g
Вершки 33% 500 мл|500|ml
Сметана 20% 350г|350|g
Цукор 1кг|1|kg
Какао 1/2 кг|0.5|kg
Борошно в/г 1 000 г|1000|g
Вершковий сир 0,5 кг|0.5|kg
Молоко згущене 370г ж/б|370|g
Unsalted butter 2 x 250g|500|g
Self raising flour 1.5kg|1.5|kg
Eggs free range x12|12|piece
Eggs 12pk|12|piece
Double cream 300ml e|300|ml
Icing sugar 500g e|500|g
Vanilla extract 38ml (1.3 fl oz)|38|ml
Baking soda 8oz 227g|227|g
Caixa bolo 1 kg|-
Caixa cupcakes 12 un|12|piece
Caixa p/ 6 un|6|piece
Caixa 25x25x15 10un|10|piece
Copos sobremesa 200ml|-
Copos 200ml|-
Saco pasteleiro 50un|50|piece
Forminhas papel 100un|100|piece
Taças 100 ml|-
Cream cheese (2 pack) 200g|-
Farinha 5kg oferta 1kg|-
Leite 1L Leve 6 Pague 5|-
Açúcar 1kg L3P2|-
Chocolate 811 callets 2,5kg|2.5|kg
Leite 1L cx6|6|L
Leite 1L c/6|6|L
Leite 6un1L|6|L
Manteiga 4 x 1/4 kg|1|kg
Farinha kg|-
Gelatina 6fls 10g|10|g
Gelatina 6 folhas 10g|10|g
Leite 1 L nº 6|-
Natas 200ml 2un|400|ml
Pistácio 100gr s/casca|100|g
Açúcar 1Kg.|1|kg
Nutella 750 g.|750|g
Manteiga 250g(2)|500|g
Manteiga 250g 2x|500|g
Sal 1kg fino|1|kg
Papel vegetal 8m|-
Papel vegetal 1 un 8 m|1|piece
Leite 200ml x 3 un|600|ml
Leite 3un x 200ml|600|ml
Leite 3 x 6 x 200ml|-
Ovos dúzia XL|12|piece
Ovos duas dúzias|24|piece
Two dozen eggs|24|piece
Eggs half dozen|6|piece
Farinha dois kg|2|kg
Leite 1000ml|1000|ml
Leite 1 000 ml|1000|ml
Ovos (12)|12|piece
Ovos M 12|12|piece
Ovos L 6|6|piece
Farinha 1kg T55|1|kg
Queijo creme 2 un 150 g|300|g
Iogurte 4 un 125 g|500|g
Pack 4 iogurtes 125 g|500|g
Fermento 6 saquetas 5 g|30|g
Chocolate 200 g (2 un)|400|g
Baunilha 2 ml|2|ml
Nata 35% 1L|1|L
Gelatina 10 folhas 17 g|17|g
Яйця 1 десяток|10|piece
Leite de coco 400 ml|400|ml
Bolo 18 cm|-
Caixa 20 x 20 cm|-
Caixas 20x20x15 10 un|10|piece
Ovos 30 unidades|30|piece
Creme 1 lt|1|L
Sal 1 pacote|-
Mel 500 gramas|500|g
Folhas de gelatina 6 un|6|piece
Fita 5 m|-
Fermento 11g x 3|33|g
Milk 6 pack 1 l|6|L
Ovo L 12 un.|12|piece
Chocolate 1 lb|-
Butter 8 oz|-
Water 1 gal|-
Garrafa 500 ml|-
Forminhas cupcake|-
Flour|-
Kinder 2 go|-
Sugar 0 kg|-
7UP g|-
Farinha 1 kg + 250 g|-
Farinha 1 kg (4 x 250 g)|1|kg
Iogurte 4 125 g|500|g
Leite 1 L 6|6|L
Pack 6 leite 1 L|6|L
Iogurte 125 g c/ 6|750|g
Leite 6 x 1 L x 2|12|L
Farinha 0,5-1 kg|-
Leite x2 1 L|2|L
Massa X 1 kg|1|kg
Ovos 12 L|12|piece
Ovos 12 G|12|piece
Massa fresca 4 ovos|-
Leite um 1 L|1|L
Açúcar 1,000 g|-
Pack leite 1 L|-
Fermento saquetas 11 g|-
Farinha 55|-
Farinha ~1 kg|1|kg
Leite 1L 0,89€|1|L
Farinha 55 1 kg|1|kg
Chocolate 4 unidades de 100 g|400|g
Fermento 5 un de 11 g|55|g
Café 250 g 2 un|500|g
Leite 1L pack seis|6|L
Leite 1 L vinte|20|L
Leite twin pack 1 L|2|L
Ovos 1 dúzia (12 un)|12|piece
Cacau 22/24% 1 kg|1|kg
Iogurte 125gx4|500|g
Ovos 2 x 12 un|24|piece
Manteiga 2 x 125 g + 125 g|375|g
Açúcar 1 kg 1,09|1|kg
Farinha 10 kg/saco|10|kg
Morangos caixa 500 g|500|g
Leite 1 L seis unidades|6|L
Farinha T 65 1 kg|1|kg
Natas 2 dl|200|ml
Farinha kg 1|1|kg
Massa com ovos 500 g|500|g
Ovos moles 200 g|200|g
`, false);
