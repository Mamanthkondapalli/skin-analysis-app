import { Product } from '../src/catalog';
import { rankForConcern, rankProduct } from '../src/ranking';

const product = (over: Partial<Product>): Product => ({
  id: 'p',
  name: 'Test',
  brand: 'Brand',
  slot: 'treat',
  inci: [],
  actives: [],
  rating: null,
  reviewCount: null,
  priceTier: null,
  source: 'seed',
  url: null,
  ...over,
});

describe('ranking formula', () => {
  it('scores a matching high-evidence active above a non-match', () => {
    const match = rankProduct(product({ actives: ['adapalene'] }), {
      concern: 'acne',
      maxReviews: 1000,
      preferredPriceTier: null,
    });
    const noMatch = rankProduct(product({ actives: ['hyaluronic_acid'] }), {
      concern: 'acne',
      maxReviews: 1000,
      preferredPriceTier: null,
    });
    expect(match).toBeGreaterThan(noMatch);
  });

  it('rewards rating × log-scaled review volume', () => {
    const popular = rankProduct(
      product({ actives: ['niacinamide'], rating: 4.6, reviewCount: 5000 }),
      { concern: 'oiliness', maxReviews: 5000, preferredPriceTier: null },
    );
    const obscure = rankProduct(
      product({ actives: ['niacinamide'], rating: 4.6, reviewCount: 3 }),
      { concern: 'oiliness', maxReviews: 5000, preferredPriceTier: null },
    );
    expect(popular).toBeGreaterThan(obscure);
  });

  it('penalises irritancy: azelaic outranks glycolic at parity for hyperpigmentation', () => {
    const azelaic = rankProduct(product({ actives: ['azelaic_acid'] }), {
      concern: 'hyperpigmentation',
      maxReviews: 0,
      preferredPriceTier: null,
    });
    const glycolic = rankProduct(product({ actives: ['glycolic_acid'] }), {
      concern: 'hyperpigmentation',
      maxReviews: 0,
      preferredPriceTier: null,
    });
    expect(azelaic).toBeGreaterThan(glycolic);
  });

  it('rankForConcern only returns products relevant to the concern, sorted', () => {
    const pool = [
      product({ id: 'a', actives: ['adapalene'] }),
      product({ id: 'b', actives: ['hyaluronic_acid'] }),
      product({ id: 'c', actives: ['salicylic_acid'] }),
    ];
    const ranked = rankForConcern(pool, 'acne');
    expect(ranked.map((r) => r.product.id)).not.toContain('b');
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1].score).toBeGreaterThanOrEqual(ranked[i].score);
    }
  });
});
