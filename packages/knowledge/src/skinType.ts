import { AttributeVector } from '@skin/vision';

/**
 * Baumann-style axes derived as RULES over measured attributes — never a
 * model output. Thresholds sit at score 50 (logistic midpoint) except
 * sensitivity, where redness is weighted with acne as irritation proxies.
 */
export interface SkinType {
  oilDry: 'oily' | 'dry' | 'combination' | 'balanced';
  sensitivity: 'sensitive' | 'resistant';
  pigmentation: 'pigmented' | 'non_pigmented';
  aging: 'wrinkled' | 'tight';
}

export function deriveSkinType(v: AttributeVector): SkinType {
  const oily = v.oiliness.score >= 50;
  const dry = v.dryness.score >= 50;
  let oilDry: SkinType['oilDry'];
  if (oily && dry) oilDry = 'combination';
  else if (oily) oilDry = 'oily';
  else if (dry) oilDry = 'dry';
  else oilDry = 'balanced';
  return {
    oilDry,
    sensitivity:
      v.redness.score * 0.7 + v.acne.score * 0.3 >= 45 ? 'sensitive' : 'resistant',
    pigmentation: v.hyperpigmentation.score >= 50 ? 'pigmented' : 'non_pigmented',
    aging: v.fineLines.score >= 50 ? 'wrinkled' : 'tight',
  };
}
