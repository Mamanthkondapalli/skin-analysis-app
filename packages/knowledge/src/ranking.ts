import { Product } from './catalog';
import { activeById } from './kb';

export interface RankingInputs {
  concern: string;
  /** Highest review count in the candidate pool, for normalisation. */
  maxReviews: number;
  /** User price preference tier 1–3; null = no preference. */
  preferredPriceTier: 1 | 2 | 3 | null;
}

/**
 * score = 0.35·ingredient_match
 *       + 0.25·rating_norm · log1p(review_count)/log1p(max_reviews)
 *       + 0.20·derm_evidence_weight
 *       + 0.10·price_fit
 *       − 0.10·irritant_penalty
 */
export function rankProduct(p: Product, inp: RankingInputs): number {
  const relevant = p.actives
    .map((id) => activeById.get(id))
    .filter((a) => a && a.concerns.includes(inp.concern));

  const ingredientMatch = Math.min(1, relevant.length / 2);

  const ratingNorm = p.rating != null ? p.rating / 5 : 0.5;
  const reviewFactor =
    p.reviewCount != null && inp.maxReviews > 0
      ? Math.log1p(p.reviewCount) / Math.log1p(inp.maxReviews)
      : 0.3;

  const evidence = relevant.length
    ? Math.max(...relevant.map((a) => a!.evidenceWeight))
    : 0;

  const priceFit =
    inp.preferredPriceTier == null || p.priceTier == null
      ? 0.5
      : 1 - Math.abs(p.priceTier - inp.preferredPriceTier) / 2;

  const irritantPenalty = p.actives.length
    ? Math.max(...p.actives.map((id) => activeById.get(id)?.irritancy ?? 0))
    : 0;

  const score =
    0.35 * ingredientMatch +
    0.25 * ratingNorm * reviewFactor +
    0.2 * evidence +
    0.1 * priceFit -
    0.1 * irritantPenalty;
  return Math.round(score * 1000) / 1000;
}

export function rankForConcern(
  products: Product[],
  concern: string,
  preferredPriceTier: 1 | 2 | 3 | null = null,
): Array<{ product: Product; score: number }> {
  const candidates = products.filter((p) =>
    p.actives.some((id) => activeById.get(id)?.concerns.includes(concern)),
  );
  const maxReviews = Math.max(0, ...candidates.map((p) => p.reviewCount ?? 0));
  return candidates
    .map((product) => ({
      product,
      score: rankProduct(product, { concern, maxReviews, preferredPriceTier }),
    }))
    .sort((a, b) => b.score - a.score);
}
