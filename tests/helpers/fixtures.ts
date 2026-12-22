import { SAMPLE } from '../../src/import/sample';

export const sampleJson = JSON.stringify(SAMPLE);

/** Every odd shape the old app could have stored. */
export const messyJson = JSON.stringify({
  settings: { hourlyRate: '13,5', box: -2, markup: 75 },
  ingredients: [
    { id: 'flour', name: 'Flour', price: 0.89, amount: 1, unit: 'kg', checked: '2026-07-18' },
    { id: 'milk', name: 'Milk', price: '1,15', amount: 1, unit: 'L', checked: '2026-02-31' },
    { id: 'eggs', name: 'Eggs', price: 2.39, amount: 12, unit: 'piece' },
    { id: 'salt', name: 'Salt', price: 0.5, amount: 0, unit: 'g' },
    { id: 'flour', name: 'Second flour', price: 2, amount: 1, unit: 'kg' },
    { id: 'noprice', name: 'No price', amount: 1, unit: 'kg' },
    { id: 'badprice', name: 'Bad price', price: '2,49 €', amount: 1, unit: 'kg' },
    { id: 'negprice', name: 'Negative price', price: -1, amount: 1, unit: 'kg' },
  ],
  recipes: [
    {
      id: 'scaled', name: 'Scaled', type: 'cake', tinCm: 22, menuVisible: false, labourHours: 1.25,
      lines: [
        { id: 'a', ingredientId: 'flour', amount: 149.38271604938272, unit: 'g' },
        { id: 'b', ingredientId: 'milk', amount: 0.25, unit: 'L' },
        { id: 'c', ingredientId: 'eggs', amount: 4.481481481481482, unit: 'g' },
      ],
    },
    { id: 'priced', name: 'Priced', type: 'dessert', tinCm: 0, myPrice: 42.5, lines: [{ ingredientId: 'flour', amount: 1, unit: 'kg' }] },
    { id: 'free', name: 'Free', type: 'pie', myPrice: 0, lines: [{ ingredientId: 'flour', amount: 300, unit: 'g' }] },
    {
      id: 'broken', name: '', markup: 'lots',
      lines: [
        { ingredientId: 'gone', amount: 5, unit: 'g' },
        { ingredientId: 'flour', amount: null, unit: 'g' },
        { ingredientId: 'flour', amount: -3, unit: 'g' },
        { ingredientId: 'salt', amount: 5, unit: 'g' },
        null,
      ],
    },
    { id: 'typed', name: 'Typed price', myPrice: '42,50 €', lines: [{ ingredientId: 'negprice', amount: 100, unit: 'g' }] },
    { id: 'minus', name: 'Minus price', myPrice: -5, lines: [{ ingredientId: 'badprice', amount: 50, unit: 'g' }] },
  ],
});
