import { describe, expect, it } from 'vitest';
import { kindOf, usualUnit } from '../../src/domain/kinds';

const cases = (text: string) => text.trim().split('\n').map((line) => {
  const [name, amount, unit] = line.split('|').map((part) => part.trim());
  return [name!, Number(amount), unit === '-' ? null : unit!] as const;
});

describe('the unit of an amount', () => {
  // Things she buys all the time: these must not ask.
  it.each(cases(`
Farinha|1|kg
Farinha T55 Branca de Neve|1|kg
Farinha|0.5|kg
Farinha|1.5|kg
Farinha|1000|g
Flour|1|kg
Борошно|1|kg
Açúcar|1|kg
Açúcar em pó|250|g
White sugar|500|g
Цукор|1|kg
Manteiga|250|g
Unsalted butter|250|g
Масло|200|g
Chocolate|200|g
Chocolate negro|0.5|kg
Cacau em pó|125|g
Queijo creme|300|g
Cream cheese|300|g
Mascarpone|500|g
Amêndoa laminada|100|g
Walnuts|150|g
Leite em pó|400|g
Milk powder|400|g
Leite|1|L
Leite meio gordo|1|L
Молоко|900|ml
Milk|500|ml
Buttermilk|500|ml
Natas|200|ml
Double cream|300|ml
Вершки|500|ml
Óleo|1|L
Azeite|750|ml
Água|1|L
Água|500|ml
Rum|700|ml
Dark rum|700|ml
Ром|500|ml
Licor|700|ml
Licor de café|500|ml
Vinho do Porto|750|ml
Vinagre|500|ml
Sumo de laranja|500|ml
Lemon juice|500|ml
Ovos|1|piece
Ovos M|12|piece
Яйця|10|piece
Eggs|6|piece
Caixa para bolo|1|piece
Caixas|25|piece
Коробка|1|piece
Cake boards|10|piece
Cake drum|1|piece
Velas|100|piece
Свічки|100|piece
Topper|1|piece
Straws|100|piece
Forminhas|100|piece
Forminhas cupcake|60|piece
Caixa cupcakes branca|10|piece
Cake box|5|piece
Farinha de arroz|1|kg
Leite de aveia|1|L
Вершкове масло|200|g
Соняшникова олія|1|L
Цукрова пудра суха|250|g
Cupcake cases|100|piece
`))('%s, %d: %s', (name, amount, unit) => expect(usualUnit(kindOf(name), amount)).toBe(unit));

  // Not certain, so she is asked.
  it.each(cases(`
Farinha|25|-
Farinha|2|-
Leite|5|-
Fermento|5|-
Baunilha|1|-
Baunilha|2|-
Baunilha|50|-
Manteiga|1|-
Chocolate|1|-
Rum|1|-
Limão|1|-
Palitos|50|-
Folhas de gelatina|50|-
Papel vegetal|1|-
Papel de arroz|1|-
Leite de coco|400|-
Leite de amêndoa|1|-
Óleo de coco|500|-
Leite Nido|400|-
Leite condensado|370|-
Essência de baunilha|50|-
Extrato de baunilha|100|-
Aroma de rum|50|-
Café|250|-
Creme de barrar|400|-
Creme de pistácio|200|-
Manteiga de amendoim|350|-
Peanut butter|350|-
Nutella|750|-
Manteiga líquida|500|-
Mel|500|-
Iogurte|125|-
Iogurte líquido|1|-
Claras de ovo|1|-
Claras líquidas|500|-
Ovo líquido|1000|-
Gemas pasteurizadas|1|-
Egg whites|500|-
Cápsulas|100|-
Bases|50|-
Placas|50|-
Copos|50|-
Copos|200|-
Garrafas|500|-
Água de rosas|100|-
Água de coco|330|-
Passas ao rum|200|-
Trufas de rum|200|-
Bolacha com chocolate|200|-
Oreo|1|-
Bananas|1|-
Corante|1|-
Corante gel|35|-
Molho de chocolate|300|-
Licor|1|-
Massa com ovos|500|-
Ice cream|500|-
Sour cream|200|-
Cream of tartar|50|-
Noz-moscada|40|-
Sumo|1|-
Rum|70|-
Água|33|-
Vinho|75|-
Pão de leite|200|-
Pudim de leite|400|-
Rebuçados de nata|200|-
Cream crackers|200|-
Ovos de chocolate|200|-
Chocolate eggs|100|-
Morangos caixa|500|-
Caixa morangos|500|-
Chocolate box|200|-
Bombons caixa|200|-
Red velvet|500|-
Fish oil capsules|100|-
Milk chocolate|100|-
Walnut oil|250|-
Butter paper|50|-
`))('%s, %d: asks', (name, amount, unit) => expect(usualUnit(kindOf(name), amount)).toBe(unit));

  it('is pieces for what is counted, before there is an amount', () => {
    expect(usualUnit(kindOf('Ovos'), null)).toBe('piece');
    expect(usualUnit(kindOf('Farinha'), null)).toBeNull();
    expect(usualUnit(kindOf(''), 1)).toBeNull();
  });
});
