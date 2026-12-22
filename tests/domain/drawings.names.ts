import type { CakeType } from '../../src/domain/types';
import type { CakeDrawingName } from '../../src/drawings/cakes';
import type { IngredientDrawingName } from '../../src/drawings/ingredients';

/*
 * Names a baker in Porto may write, and the drawing each should get. One name on a line, then the
 * drawing. The rule behind them: a wrong drawing is worse than the standard one.
 */

const read = <Drawing extends string>(text: string): [string, Drawing][] =>
  text.trim().split('\n').map((line) => {
    const at = line.lastIndexOf('|');
    return [line.slice(0, at).trim(), line.slice(at + 1).trim() as Drawing];
  });

const ofType = (type: CakeType, text: string): [string, CakeType, CakeDrawingName][] =>
  read<CakeDrawingName>(text).map(([name, drawing]) => [name, type, drawing]);

export const CAKE_CASES = [
  ...ofType('cheesecake', `
Cheesecake de frutos vermelhos|berryCheesecake
Cheesecake de maracujá|passionCheesecake
Cheesecake de Oreo|cheesecake
Cheesecake Lotus|caramelCheesecake
Cheesecake basco|basque
Tarte de queijo basca|basque
San Sebastián|basque
Cheesecake New York 20cm|plainCheesecake
Cheesecake de morango sem açúcar|strawberryCheesecake
Kinder Bueno cheesecake|chocolateCheesecake
Чизкейк з маком|cheesecake
Чизкейк Нью-Йорк|plainCheesecake
Баскський чізкейк|basque
Львівський сирник|cheesecake
BASQUE CHOCOLATE cheesecake 18 cm|basque
Баскский чизкейк «Сан-Себастьян»|basque
Classic|plainCheesecake
Класичний чизкейк|plainCheesecake
Vanilla cheesecake|plainCheesecake
Cheesecake|cheesecake
|cheesecake
Pistachio & raspberry cheesecake|pistachio
Cheesecake de limão|lemonCheesecake
Lemon meringue cheesecake|lemonCheesecake
Limão merengado|lemonCheesecake
Лимонний чизкейк|lemonCheesecake
Cheesecake de lima|lemonCheesecake
Cheesecake de laranja|orangeCheesecake
Cheesecake de chocolate|chocolateCheesecake
Шоколадный чизкейк|chocolateCheesecake
Triple chocolate cheesecake|chocolateCheesecake
Cheesecake de caramelo salgado|caramelCheesecake
Cheesecake de doce de leite|caramelCheesecake
Чизкейк солёная карамель|caramelCheesecake
Cheesecake de coco|coconutCheesecake
Cheesecake de mel e noz|honeyCheesecake
Чизкейк «Медовик»|honeyCheesecake
Cheesecake de café|coffeeCheesecake
Tiramisu cheesecake|coffeeCheesecake
Чизкейк Наполеон|cheesecake
Pavlova cheesecake de morango|strawberryCheesecake
Cheesecake cor-de-rosa de framboesa|raspberryCheesecake
White chocolate and raspberry cheesecake|raspberryCheesecake
Cheesecake de chocolate branco|cheesecake
Чизкейк з малиною|raspberryCheesecake
Морквяний чизкейк|cheesecake
Red velvet cheesecake|cheesecake
Strawberry and raspberry cheesecake|berryCheesecake
Чизкейк с вишней|berryCheesecake
Blueberry|berryCheesecake
Cheesecake para a Mel|cheesecake
Cheesecake sem lactose|cheesecake
Cheesecake de manga|cheesecake
`),
  ...ofType('cake', `
Bolo de noz|nut
Bolo de nozes e café|nut
Bolo de amêndoa|nut
Bolo de bolacha|biscuitCake
Bolo de bolacha maria|biscuitCake
Bolo rei|cake
Bolo Rainha|cake
Bolo de chocolate|chocolate
Bolo de chocolate e morango|chocolateRaspberry
Bolo mármore|cake
Bolo de iogurte|cake
Bolo de laranja|orange
Bolo de laranja e chocolate|orange
Bolo de limão e sementes de papoila|lemon
Tarte de limão merengada|lemon
Tarte de maçã|apple
Tarte de amêndoa|nut
Tarte de bolacha|biscuitCake
Bolo de mousse de chocolate|chocolate
Bolo de mel da Madeira|cake
Bolo de melancia|cake
Meio bolo de cenoura|carrot
Bolo de cenoura com cobertura de chocolate|carrot
Bolo de cenoira|carrot
Bolo de chocolat|chocolate
Bolo de choclate|chocolate
Bolo de limao 1kg|lemon
Bolo de claras|cake
Bolo de coco e ananás|coconut
Torta de laranja|roll
Torta de cenoura|roll
Bolo floresta negra|chocolateRaspberry
Bolo de aniversário unicórnio|cake
Bolo princesa da Lima|cake
Bolo para a Dona Lima|cake
Bolo da avó Clara|cake
Naked cake de frutos do bosque|strawberry
Bolo de casamento 3 andares|cake
Red Velvet 18cm|redVelvet
Bolo red velvet|redVelvet
Carrot cake with walnuts|carrot
Banana bread|cake
Coffee and walnut cake|nut
Victoria sponge|strawberry
Chocolate fudge cake|chocolate
Ferrero Rocher cake|chocolate
Raspberry cake|raspberryCake
Opera cake|chocolate
Poppy seed cake|cake
Medovik|honey
Мёдовик|honey
Торт Наполеон|napoleon
Київський торт|cake
Киевский торт|cake
Торт Прага|chocolate
Торт Спартак|chocolate
Сметанник|cake
Сметанный торт|cake
Торт Пташине молоко|cake
Торт Рыжик|honey
Муравейник|cake
Торт Мурашник|cake
Чорний принц|chocolate
Зебра|cake
Торт Графские развалины|cake
Медовий торт з чорносливом|honey
Торт з чорносливом|cake
Паска|cake
Кулич пасхальный|cake
Маковий рулет|roll
Рулет з вишнею|roll
Вишневий пиріг|cake
Яблучний пиріг|apple
Шарлотка|apple
Морковный торт|carrot
Торт «Червоний оксамит»|redVelvet
Шоколадный торт с вишней|chocolateRaspberry
Торт полуничний|strawberry
Ягідний торт|strawberry
Торт Ведмедик|cake
Торт на 2 кг для Мелании|cake
Cheesecake|cheesecake
Cheesecake de limão|lemonCheesecake
Классический чизкейк|plainCheesecake
Bolo de pistácio|pistachio
Фісташковий торт|pistachio
Фисташка-малина|pistachio
Bolo de lima|lemon
Bolo da Mel|cake
Bolo do João e da Mel|cake
Bolo para a Mel|cake
Bolo para a Mel de chocolate|chocolate
bolo para a mel|cake
Bolo de mel|honey
Bolo da Ana Lima|cake
Cake for Honey|cake
Cake for Victoria|cake
Birthday cake for Cherry|cake
Торт для Малины|cake
Торт для Марії з полуницею|strawberry
Bolo sem chocolate|cake
Bolo de chocolate sem glúten|chocolate
Bolo de chocolate s/ açúcar nem mel|chocolate
Bolo de laranja sem lactose|orange
Торт без меду|cake
Honey-free cake|cake
Bolo de brigadeiro|chocolate
Торт «Празький»|chocolate
Ferrero|chocolate
Bolo de chocolate branco|cake
Chocolate branco e framboesa|raspberryCake
Chocolate and blueberry cake|chocolate
Chocolate and raspberry layer cake with pistachio cream|chocolateRaspberry
Bolo de framboesa e chocolate negro|chocolateRaspberry
П’яна вишня|chocolateRaspberry
П'яна вишня|chocolateRaspberry
Вишня п’яна|chocolateRaspberry
Вишня п'яна|chocolateRaspberry
Шоколадно-вишневий|chocolateRaspberry
Strawberry and cream|strawberry
Клубника со сливками|strawberry
Полуничний торт|strawberry
Bolo de framboesa|raspberryCake
Малиновий торт|raspberryCake
Blueberry cake|cake
Orange cake|orange
Апельсиновий торт|orange
Bolo de tangerina|orange
Bolo de limão com pepitas de chocolate|lemon
Морквяний торт|carrot
Медівник|honey
Bolo de coco|coconut
Кокосовий «Рафаелло»|coconut
Salted caramel|caramel
Bolo de doce de leite|caramel
Солона карамель|caramel
Napoleão|napoleon
Chocolate mousse cake|chocolate
Swiss roll|roll
Рулет із маком|roll
Torta de Azeitão|roll
Bolo de avelã|nut
Ореховый торт|nut
Горіховий торт|nut
Bolo de maçã e canela|apple
Apple pie|apple
Яблочный пирог|apple
Tarte de chocolate|chocolate
Tarte Tatin|apple
Tarte de morango com natas|fruitTart
Tarte de maçã com natas|apple
Tarte de limão e natas|lemon
Tarte de limão com base de bolacha|lemon
Tarte de limão com natas e bolacha|lemon
Tarte de natas|custardTart
Tarte de natas e morango|fruitTart
Tarte de abóbora com natas|cake
Tarte fria de queijo|cheesecake
Bolo de café e bolacha|cake
Bolo de chocolate com bolacha Oreo|chocolate
Bolo de morango e bolacha|strawberry
Bolo de laranja com cobertura de bolacha|orange
Торт з печива|biscuitCake
Торт из печенья|biscuitCake
Шоколадный торт с печеньем|chocolate
Bolo com creme de leite|cake
Bolo de leite creme|cake
Bolo de pudim|cake
Bolo de pudim de chocolate|chocolate
Bolo de pastel de nata|cake
Bolo de baba de camelo|caramel
Bolo rolo|roll
Bolo de rolo|roll
Bolo de limão com leite de coco|lemon
Bolo sem leite de coco|cake
Bolo de laranja sem leite de coco|orange
Bolo sem pepitas de chocolate|cake
Bolo sem glúten de chocolate|chocolate
Bolo sem ovos de laranja|orange
Cake without coconut milk|cake
Bolo de cacau e caramelo|chocolate
Tarte de coco|coconut
Bolo de aniversário da Clara de chocolate|chocolate
Торт с белым шоколадом и малиной|raspberryCake
Birthday cake for Marta|cake
Торт на день народження|cake
Melon cake|cake
Pineapple cake|cake
Donut cake|cake
`),
  ...ofType('dessert', `
Queijada|dessert
Queijadas de Sintra|dessert
Bolo de arroz|dessert
Lemon meringue pie|lemon
Tarte de natas|custardTart
Pastéis de nata|custardTart
Natas do céu|mousse
Baba de camelo|caramelMousse
Pudim flan|pudim
Pudim Abade de Priscos|pudim
Leite creme|pudim
Arroz doce|dessert
Aletria|dessert
Serradura|mousse
Mousse de chocolate|chocolateMousse
Mousse de maracujá|passionMousse
Doce da casa|dessert
Molotof|dessert
Farófias|dessert
Suspiros|pavlova
Salame de chocolate|dessert
Brigadeiros (25 un.)|dessert
Beijinhos de coco|dessert
Melão|dessert
Mil-folhas|napoleon
Millefeuille|napoleon
Cupcakes de baunilha (12)|dessert
Cake pops|dessert
Bolachas decoradas|dessert
Cookies de chocolate|dessert
Apple crumble|apple
Eton mess|dessert
Sticky toffee pudding|caramel
Pumpkin pie|dessert
Cinnamon rolls|dessert
Macarons|dessert
Profiteroles|dessert
Éclairs de café|dessert
Tiramisú|tiramisu
Tiramissu|tiramisu
Птичье молоко|dessert
Сирники|dessert
Сырники со сметаной|dessert
Сирна паска|dessert
Лимонний тарт|lemon
Кейк-попси|dessert
Эклеры|dessert
Зефир домашний|dessert
Пахлава|dessert
Трубочки зі згущонкою|dessert
Горішки зі згущонкою|dessert
Картошка пирожное|dessert
Tarte de queijo|cheesecake
Tiramisù|tiramisu
Тірамісу|tiramisu
Fruit tart|fruitTart
Tarte de fruta|fruitTart
Tarte de morango|fruitTart
Tarte de frutos vermelhos|fruitTart
Тарталетки з ягодами|fruitTart
Tarte de abóbora|dessert
Tarte|dessert
Tarte de requeijão|dessert
Nut tart|nut
Brownie with walnuts|brownie
Брауні|brownie
Pavlova|pavlova
Pavlova de limão|pavlova
Десерт «Павлова» з полуницею|pavlova
Pastel de nata|custardTart
Pastel de nata de chocolate|custardTart
Pastéis de Belém|custardTart
Custard tart|custardTart
Tarte de nata|custardTart
Pudim|pudim
Pudim de laranja|pudim
Pudim de leite condensado|pudim
Flan|pudim
Crème caramel|pudim
Крем-брюле|pudim
Мус маракуєвий|passionMousse
Mousse de leite condensado|mousse
Leite-creme|pudim
Crème brûlée|pudim
Pudim de ovos|pudim
Pudim de chocolate|chocolateMousse
Panna cotta|mousse
Панакота|mousse
Panna cotta de morango|berryMousse
Panna cotta com frutos vermelhos|berryMousse
Panna cotta de caramelo|caramelMousse
Mousse de café|coffeeMousse
Mousse de limão|mousse
Шоколадний мус|chocolateMousse
Mousse|mousse
Lemon cupcakes|dessert
Éclairs de chocolate|dessert
Gelado de morango|dessert
Semifrio de morango|dessert
Quindim de coco|dessert
Морозиво полуничне|dessert
`),
];

export const INGREDIENT_CASES = read<IngredientDrawingName>(`
Farinha T55 Branca de Neve 1kg|flour
Farinha de trigo|flour
Farinha com fermento|flour
Farinha s/ fermento|flour
Farinha de amêndoa|almond
Farinha de arroz|flour
Farinha Maizena|flour
Amido de milho|flour
Açúcar branco RAR|sugar
Acucar|sugar
Açucar em pó|sugar
Açúcar mascavado|sugar
Açúcar baunilhado|vanilla
Açúcar de coco|sugar
Iogurte natural sem açúcar|yoghurt
Leite sem açúcar|milk
Chocolate sem açúcar|chocolate
Cacau magro em pó|cocoa
Chocolate em pó Pantagruel|chocolate
Chocolate de culinária Nestlé 200g|chocolate
Chocolate branco|chocolate
Pepitas de chocolate|chocolate
Nutella|chocolate
Ovos M|eggs
Ovos (dúzia)|eggs
Gemas pasteurizadas|eggs
Claras|eggs
Ovos moles|jar
Manteiga sem sal Mimosa|butter
Manteiga com sal|butter
Manteiga de amendoim|peanut
Manteiga de cacau|cocoa
Margarina Vaqueiro|butter
Vaqueiro líquida|butter
Becel|butter
Óleo|oil
Óleo de girassol Fula|oil
Óleo de coco|coconut
Azeite|oil
Leite meio gordo Mimosa 1L|milk
Leite condensado|condensedMilk
Leite condensado cozido|caramel
Leite de coco|coconut
Leite em pó|milk
Leite de amêndoa|almond
Doce de leite|caramel
Creme de leite|cream
Creme vegetal|butter
Creme pasteleiro|jar
Creme de queijo|creamCheese
Creme de pistácio|pistachio
Creme de avelã|hazelnut
Creme tártaro|bakingPowder
Natas para bater 35%|cream
Nata|cream
Natas vegetais|cream
Chantilly em pó|cream
Queijo creme Philadelphia|creamCheese
Queijo mascarpone|mascarpone
Mascarpone Galbani 500g|mascarpone
Requeijão|creamCheese
Ricota|creamCheese
Iogurte grego|yoghurt
Skyr|yoghurt
Noz|walnut
Nozes|walnut
Miolo de noz|walnut
Noz-moscada|cinnamon
Noz moscada moída|cinnamon
Noz pecan|walnut
Noz de macadâmia|jar
Amêndoa laminada|almond
Amendoim torrado|peanut
Avelãs|hazelnut
Pistácios|pistachio
Pinhões|jar
Caju|jar
Passas|jar
Tâmaras|jar
Coco ralado|coconut
Côco ralado|coconut
Canela em pó|cinnamon
Pau de canela|cinnamon
Cravinho|cinnamon
Erva-doce|cinnamon
Sementes de papoila|jar
Sal fino|salt
Sal|salt
Salsa|jar
Fermento Royal|bakingPowder
Fermento de padeiro|bakingPowder
Bicarbonato de sódio|bakingPowder
Sumo de limão|lemon
Raspa de laranja|orange
Essência de limão|lemon
Essência de baunilha|vanilla
Vagem de baunilha|vanilla
Extrato de amêndoa|almond
Aroma de morango|strawberry
Corante vermelho|jar
Morangos|strawberry
Framboesas congeladas|raspberry
Mirtilos|blueberry
Amoras|blackberry
Frutos vermelhos congelados|raspberry
Cerejas em calda|cherry
Ginjinha|jar
Maracujá|passionFruit
Polpa de maracujá|passionFruit
Manga|mango
Ananás em calda|jar
Pêssego em calda|peach
Abóbora|jar
Cenouras|jar
Maçãs reineta|apple
Banana da Madeira|banana
Doce de morango|jam
Compota de frutos vermelhos|jam
Geleia|jam
Marmelada|jam
Mel|honey
Melaço|honey
Xarope de glucose|honey
Café solúvel Delta|coffee
Vinho do Porto|jar
Rum|jar
Licor de café|jar
Folhas de gelatina|gelatine
Gelatina de morango|gelatine
Bolacha Maria|biscuits
Palitos la reine|biscuits
Palitos (decoração)|sprinkles
Bolachas Oreo|biscuits
Lotus Biscoff|biscuits
Creme Lotus|biscuits
Massa folhada|pastry
Massa quebrada|pastry
Massa areada|pastry
Pasta de açúcar|sugar
Maçapão|almond
Pérolas de açúcar|sprinkles
Velas|sprinkles
Água|jar
Caixa para bolo 25x25|box
Base de cartão 20cm|box
Cartão para bolo|box
Papel manteiga|bakingPaper
Papel vegetal|bakingPaper
Papel de alumínio|bakingPaper
Película aderente|bakingPaper
Formas de papel para queques|box
Saco de pasteleiro|box
Laço|box
Fita de cetim|box
Topo de bolo|sprinkles
Sacarina|sugar
Adoçante|sugar
Flour 00|flour
Plain flour|flour
Self-raising flour|flour
Caster sugar|sugar
Double cream|cream
Sour cream|sourCream
Creme fraiche|sourCream
Cream cheese|creamCheese
Ice cream|jar
Cream of tartar|bakingPowder
Buttercream|jar
Butternut squash|jar
Buttermilk|milk
Unsalted butter|butter
Peanut butter|peanut
Baking powder|bakingPowder
Eggplant|jar
Eggs|eggs
Golden syrup|honey
Maple syrup|honey
Dark chocolate 70%|chocolate
Desiccated coconut|coconut
Vanilla paste|vanilla
Condensed milk|condensedMilk
Strawberry jam|jam
Lemon curd|lemon
Passion fruit|passionFruit
Puff pastry|pastry
Sprinkles|sprinkles
Food colouring|jar
Lemongrass|jar
Сир кисломолочний|creamCheese
Сир кисломолочний 9%|creamCheese
Кисломолочний сир|creamCheese
Творог 5%|creamCheese
Творожный сыр|creamCheese
Сир маскарпоне|mascarpone
Сметана 20%|sourCream
Вершки 33%|cream
Сливки|cream
Масло|butter
Масло 82%|butter
Масло вершкове|butter
Масло сливочное|butter
Сливочное масло|butter
Вершкове масло|butter
Масло растительное|oil
Растительное масло|oil
Масло подсолнечное|oil
Подсолнечное масло|oil
Оливковое масло|oil
Масло для смазки формы|butter
Кокосовое масло|coconut
Арахисовое масло|peanut
Арахісова паста|peanut
Какао-масло|cocoa
Олія соняшникова|oil
Молоко|milk
Згущене молоко|condensedMilk
Сгущенка|condensedMilk
Варена згущенка|caramel
Вареная сгущёнка|caramel
Молоко кокосовое|coconut
Орехи|walnut
Горіхи волоські|walnut
Грецкие орехи|walnut
Лісові горіхи|hazelnut
Кедрові горішки|jar
Мускатний горіх|cinnamon
Мускатный орех|cinnamon
Кешью|jar
Яйця С0|eggs
Яйца|eggs
Желтки|eggs
Борошно в/с|flour
Мука пшеничная|flour
Мука миндальная|almond
Цукор|sugar
Сахарная пудра|sugar
Ванільний цукор|vanilla
Ванилин|vanilla
Сода|bakingPowder
Разрыхлитель|bakingPowder
Дрожжи|bakingPowder
Крохмаль кукурудзяний|flour
Мак|jar
Манго|mango
Манка|flour
Меренга|jar
Родзинки|jar
Чорнослив|jar
Курага|jar
Лимонна кислота|bakingPowder
Лимон|lemon
Апельсини|orange
Яблука|apple
Вишня замороженая|cherry
Полуниця|strawberry
Смородина|jar
Желатин|gelatine
Шоколад чорний|chocolate
Печенье Юбилейное|biscuits
Печиво савоярді|biscuits
Коробка для торта|box
Свічки|sprinkles
Сіль|salt
Фісташкова паста|pistachio
Повидло|jam
Варення вишневе|jam
Кава мелена|coffee
Коньяк|jar
Листкове тісто|pastry
Leite s/ lactose|milk
Natas sem açúcar|cream
Natas s/açúcar 200 ml|cream
Chocolate zero açúcar|chocolate
Iogurte 0% açúcar|yoghurt
Sugar-free dark chocolate|chocolate
Gluten-free flour|flour
Dairy free butter|butter
No sugar strawberry yoghurt|yoghurt
Free range eggs|eggs
Eggs free range|eggs
Молоко без лактози|milk
Йогурт без цукру|yoghurt
Шоколад без сахара|chocolate
Вершки без додавання цукру|cream
Doce sem adição de açúcar de morango|jam
Leite sem açúcar nem mel|milk
Sem glúten|jar
Natas para o bolo de chocolate|cream
Corante para chocolate|jar
Коробка для шоколадного торта|box
Farinha T55 1 kg|flour
Борошно пшеничне в/ґ|flour
Açúcar granulado|sugar
Granulado colorido|sprinkles
Pérolas prateadas de açúcar|sprinkles
Посипка кольорова|sprinkles
Becel Gourmet|butter
Limas|lemon
Cenoura|jar
Ежевика|blackberry
Ожина|blackberry
Amoras congeladas|blackberry
Iorgurte natural|yoghurt
Eggnog|jar
Chá de lemongrass|jar
Gelado de baunilha|jar
Leite condensado cozido Nestlé|caramel
Leite condensado magro cozido|caramel
Сгущёнка варёная|caramel
Leite condensado Nestlé|condensedMilk
Згущівка|condensedMilk
Сгущёнка|condensedMilk
Natas azedas|sourCream
Сметана|sourCream
Peanuts|peanut
Арахис жареный|peanut
Maracujá congelado|passionFruit
Маракуйя|passionFruit
Пюре маракуєве|passionFruit
Manga pasteleira|box
Manga de pasteleiro descartável|box
Mangas pasteleiras|box
Saco de manga|box
Polpa de manga|mango
Doce de coco|coconut
Natas sem leite de coco|cream
Chocolate sem óleo de coco nem manteiga de cacau|chocolate
Вершки без кокосового молока|cream
Leite com cacau|cocoa
Горіх лісовий|hazelnut
Кислота лимонна|bakingPowder
Масло рафинированное подсолнечное|oil
Масло «Олейна» растительное|oil
Сгущённое молоко варёное|caramel
Без олії шоколад|chocolate
Вершки без кокосової олії|cream
Цукор кокосовий|sugar
Creme de leite|cream
Topo para bolo|sprinkles
Papel de forno|bakingPaper
Folha de alumínio|bakingPaper
Massa fresca folhada|pastry
Frutos do bosque|raspberry
Leite Mimosa condensado|condensedMilk
Пюре манго|mango
Pêssegos|peach
Персики|peach
Тесто слоёное|pastry
Shortcrust pastry|pastry
Marmelada de laranja|jam
Джем абрикосовый|jam
Raspberry jam|jam
Batata doce|jar
Doce de ovos|jar
Vinagre de maçã|jar
Apple cider vinegar|jar
Яблучний оцет|jar
Яблочный уксус|jar
Amêndoa doce|almond
Baking paper|bakingPaper
Плівка харчова|bakingPaper
Пергамент|bakingPaper
Cake box 25 cm|box
Caixa de ovos (12)|eggs
Caixa de morangos|strawberry
Коробка|box
Maltitol, xilitol|sugar
Цукрозамінник|sugar
Марципан|almond
Maple syrup 250 ml|honey
Dulce de leche|caramel
Caramelised walnuts|walnut
Хліб|jar
Кедровые орехи|jar
Орехи кешью|jar
Fermento em pó sem glúten|bakingPowder
Лимонная кислота|bakingPowder
Йод|jar
|jar
`);
