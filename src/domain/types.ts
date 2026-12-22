export type Unit = 'g' | 'kg' | 'ml' | 'L' | 'piece';
export type CakeType = 'cheesecake' | 'cake' | 'dessert';

export interface Settings {
  hourlyRate: number;
  box: number;
  energy: number;
  delivery: number;
  markup: number;
  menuTitle: string;
}

export interface Ingredient {
  id: string;
  legacyId: string | null;
  name: string;
  price: number;
  /** Package amount. Null only when an import had no usable amount. */
  amount: number | null;
  unit: Unit;
  note: string;
  /** YYYY-MM-DD */
  checkedOn: string | null;
  deletedAt: string | null;
}

export interface CakeLine {
  /** Null only when an import had no matching ingredient. */
  ingredientId: string | null;
  /** Null only when an import had no usable amount. */
  amount: number | null;
  unit: Unit;
}

export interface Cake {
  id: string;
  legacyId: string | null;
  name: string;
  type: CakeType;
  tinCm: number | null;
  description: string;
  weightLabel: string;
  onMenu: boolean;
  box: number;
  energy: number;
  delivery: number;
  labourHours: number;
  markup: number;
  /** Null means "use the suggested price". */
  myPrice: number | null;
  /** 0 for a cake that has never been saved. */
  version: number;
  lines: CakeLine[];
}

export const DEFAULT_SETTINGS: Settings = {
  hourlyRate: 12,
  box: 1.5,
  energy: 0.8,
  delivery: 0,
  markup: 60,
  menuTitle: 'Menu',
};
