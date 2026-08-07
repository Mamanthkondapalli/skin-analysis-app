export type Slot = 'cleanse' | 'treat' | 'hydrate' | 'moisturise' | 'spf';

export interface Product {
  id: string;
  name: string;
  brand: string;
  slot: Slot;
  inci: string[];
  actives: string[];
  /** 0–5 where present; Open Beauty Facts rarely has ratings, seed set does. */
  rating: number | null;
  reviewCount: number | null;
  priceTier: 1 | 2 | 3 | null;
  source: 'open-beauty-facts' | 'seed';
  url: string | null;
}

export interface Catalog {
  attribution: string;
  license: string;
  builtAt: string;
  products: Product[];
}
