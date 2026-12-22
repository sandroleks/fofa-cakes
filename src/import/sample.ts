/** The example data the old app started with. Used only to recognise it. */
export const SAMPLE = {
  "version": 1,
  "settings": {
    "hourlyRate": 12,
    "box": 1.5,
    "energy": 0.8,
    "delivery": 0,
    "markup": 60,
    "menuTitle": "Menu"
  },
  "ingredients": [
    {
      "id": "i-flour",
      "name": "Flour T55 1 kg",
      "price": 0.89,
      "amount": 1,
      "unit": "kg",
      "note": "Continente",
      "checked": "2026-07-18"
    },
    {
      "id": "i-butter",
      "name": "Unsalted butter 250 g",
      "price": 2.49,
      "amount": 250,
      "unit": "g",
      "note": "Mimosa",
      "checked": "2026-07-18"
    },
    {
      "id": "i-eggs",
      "name": "Eggs M · dozen",
      "price": 2.39,
      "amount": 12,
      "unit": "piece",
      "note": "Mercado do Bolhão",
      "checked": "2026-07-22"
    },
    {
      "id": "i-masc",
      "name": "Mascarpone Galbani 500 g",
      "price": 4.29,
      "amount": 500,
      "unit": "g",
      "note": "Continente",
      "checked": "2026-07-22"
    },
    {
      "id": "i-cheese",
      "name": "Cream cheese Philadelphia 300 g",
      "price": 3.19,
      "amount": 300,
      "unit": "g",
      "note": "Pingo Doce",
      "checked": "2026-07-25"
    },
    {
      "id": "i-sugar",
      "name": "White sugar 1 kg",
      "price": 1.09,
      "amount": 1,
      "unit": "kg",
      "note": "Sidul",
      "checked": "2026-07-18"
    },
    {
      "id": "i-pistachio",
      "name": "Pistachio paste 200 g",
      "price": 12.9,
      "amount": 200,
      "unit": "g",
      "note": "Casa Oriental",
      "checked": "2026-07-11"
    },
    {
      "id": "i-cream",
      "name": "Whipping cream 33% 500 ml",
      "price": 2.19,
      "amount": 500,
      "unit": "ml",
      "note": "Parmalat",
      "checked": "2026-07-25"
    }
  ],
  "recipes": [
    {
      "id": "r-basque",
      "name": "Basque cheesecake",
      "type": "cheesecake",
      "tinCm": 18,
      "description": "Burnt top, creamy centre, barely set.",
      "weightLabel": "1,2 kg",
      "menuVisible": true,
      "lines": [
        {
          "id": "l1",
          "ingredientId": "i-cheese",
          "amount": 600,
          "unit": "g"
        },
        {
          "id": "l2",
          "ingredientId": "i-sugar",
          "amount": 150,
          "unit": "g"
        },
        {
          "id": "l3",
          "ingredientId": "i-eggs",
          "amount": 3,
          "unit": "piece"
        },
        {
          "id": "l4",
          "ingredientId": "i-cream",
          "amount": 250,
          "unit": "ml"
        },
        {
          "id": "l5",
          "ingredientId": "i-flour",
          "amount": 20,
          "unit": "g"
        }
      ],
      "box": 1.5,
      "energy": 0.8,
      "delivery": 0,
      "labourHours": 2.5,
      "markup": 60,
      "myPrice": null
    }
  ]
};
