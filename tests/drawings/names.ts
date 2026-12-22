import type { CakeDrawingName } from '../../src/drawings/cakes';
import type { IngredientDrawingName } from '../../src/drawings/ingredients';
import type { CakeType } from '../../src/domain/types';

/** One name for each drawing. */
export const CAKE_NAMES: Record<CakeDrawingName, { name: string; type: CakeType }> = {
  basque: { name: 'Basque cheesecake', type: 'cheesecake' },
  plainCheesecake: { name: 'New York cheesecake', type: 'cheesecake' },
  berryCheesecake: { name: 'Raspberry cheesecake', type: 'cheesecake' },
  pistachio: { name: 'Pistachio cheesecake', type: 'cheesecake' },
  lemon: { name: 'Lemon cake', type: 'cake' },
  chocolate: { name: 'Chocolate cake', type: 'cake' },
  chocolateRaspberry: { name: 'Chocolate and raspberry', type: 'cake' },
  strawberry: { name: 'Strawberry and cream', type: 'cake' },
  carrot: { name: 'Carrot cake with walnuts', type: 'cake' },
  honey: { name: 'Medovik', type: 'cake' },
  redVelvet: { name: 'Red velvet', type: 'cake' },
  coconut: { name: 'Coconut cake', type: 'cake' },
  caramel: { name: 'Salted caramel cake', type: 'cake' },
  napoleon: { name: 'Napoleon', type: 'cake' },
  tiramisu: { name: 'Tiramisu', type: 'dessert' },
  fruitTart: { name: 'Fruit tart', type: 'dessert' },
  brownie: { name: 'Brownie', type: 'dessert' },
  pavlova: { name: 'Pavlova', type: 'dessert' },
  mousse: { name: 'Panna cotta', type: 'dessert' },
  cheesecake: { name: 'Cheesecake', type: 'cheesecake' },
  cake: { name: 'Birthday cake', type: 'cake' },
  dessert: { name: 'Éclairs', type: 'dessert' },
};

export const INGREDIENT_NAMES: Record<IngredientDrawingName, string> = {
  flour: 'Flour T55 1 kg', sugar: 'White sugar 1 kg', butter: 'Unsalted butter 250 g', eggs: 'Eggs M · dozen',
  milk: 'Whole milk 1 L', cream: 'Whipping cream 33% 500 ml', creamCheese: 'Cream cheese Philadelphia 300 g',
  mascarpone: 'Mascarpone Galbani 500 g', yoghurt: 'Greek yoghurt', chocolate: 'Dark chocolate 70%', cocoa: 'Cocoa powder',
  coffee: 'Coffee', vanilla: 'Vanilla extract', honey: 'Honey', caramel: 'Caramel sauce', salt: 'Sea salt',
  bakingPowder: 'Baking powder', biscuits: 'Digestive biscuits', gelatine: 'Gelatine sheets', oil: 'Sunflower oil',
  lemon: 'Lemons', orange: 'Oranges', strawberry: 'Strawberries', raspberry: 'Raspberries', blueberry: 'Blueberries',
  cherry: 'Cherries', banana: 'Bananas', apple: 'Apples', coconut: 'Desiccated coconut', almond: 'Ground almonds',
  hazelnut: 'Hazelnuts', walnut: 'Walnuts', pistachio: 'Pistachio paste', cinnamon: 'Cinnamon', box: 'Cake box 25 cm', jar: 'Poppy seeds',
};
