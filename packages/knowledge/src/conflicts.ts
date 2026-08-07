import { activeById } from './kb';

export interface RoutineStepInput {
  productId: string;
  actives: string[];
  time: 'am' | 'pm';
  /** applications per week */
  frequency: number;
}

export interface Violation {
  code:
    | 'retinoid_bha_same_night'
    | 'bp_oxidises_retinol'
    | 'stacked_exfoliants'
    | 'over_exfoliation'
    | 'retinoid_in_am'
    | 'vitc_in_pm'
    | 'missing_spf_with_photosensitiser'
    | 'too_many_actives_onboarding';
  message: string;
  productIds: string[];
}

const RETINOIDS = ['retinol', 'adapalene'];
const EXFOLIANTS = ['salicylic_acid', 'glycolic_acid', 'lactic_acid'];

/**
 * Pure-rules conflict checker over a proposed routine. Every rule mirrors a
 * hard constraint from the routine spec; nothing here is heuristic.
 */
export function checkRoutine(
  steps: RoutineStepInput[],
  opts: { onboarding?: boolean } = {},
): Violation[] {
  const out: Violation[] = [];
  const pm = steps.filter((s) => s.time === 'pm');
  const am = steps.filter((s) => s.time === 'am');
  const has = (list: RoutineStepInput[], ids: string[]) =>
    list.filter((s) => s.actives.some((a) => ids.includes(a)));

  const pmRetinoids = has(pm, RETINOIDS);
  const pmBha = has(pm, ['salicylic_acid']);
  if (pmRetinoids.length && pmBha.length) {
    out.push({
      code: 'retinoid_bha_same_night',
      message: 'A retinoid and BHA in the same night routine is off-limits for beginners.',
      productIds: [...pmRetinoids, ...pmBha].map((s) => s.productId),
    });
  }

  for (const list of [am, pm]) {
    const bp = has(list, ['benzoyl_peroxide']);
    const ret = has(list, ['retinol']);
    if (bp.length && ret.length) {
      out.push({
        code: 'bp_oxidises_retinol',
        message: 'Benzoyl peroxide oxidises retinol — never in the same application.',
        productIds: [...bp, ...ret].map((s) => s.productId),
      });
    }
  }

  for (const list of [am, pm]) {
    const exf = has(list, EXFOLIANTS);
    const distinct = new Set(exf.map((s) => s.productId));
    if (distinct.size > 1) {
      out.push({
        code: 'stacked_exfoliants',
        message: 'Two exfoliating products in one routine — pick one.',
        productIds: [...distinct],
      });
    }
  }

  const weeklyExfoliations = steps
    .filter((s) => s.actives.some((a) => EXFOLIANTS.includes(a)))
    .reduce((sum, s) => sum + s.frequency, 0);
  if (weeklyExfoliations > 4) {
    out.push({
      code: 'over_exfoliation',
      message: `Exfoliating ${weeklyExfoliations}×/week risks barrier damage — cap at 4.`,
      productIds: steps.filter((s) => s.actives.some((a) => EXFOLIANTS.includes(a))).map((s) => s.productId),
    });
  }

  const amRetinoids = has(am, RETINOIDS);
  if (amRetinoids.length) {
    out.push({
      code: 'retinoid_in_am',
      message: 'Retinoids are PM-only.',
      productIds: amRetinoids.map((s) => s.productId),
    });
  }

  const anyPhotosensitiser = steps.some((s) =>
    s.actives.some((a) => activeById.get(a)?.photosensitising),
  );
  const amSpf = has(am, ['sunscreen']);
  if (anyPhotosensitiser && amSpf.length === 0) {
    out.push({
      code: 'missing_spf_with_photosensitiser',
      message: 'A photosensitising active requires SPF 30+ in the AM routine.',
      productIds: [],
    });
  }

  if (opts.onboarding) {
    const activeProducts = new Set(
      steps
        .filter((s) => s.actives.some((a) => !['hyaluronic_acid', 'ceramides', 'panthenol', 'squalane', 'sunscreen', 'centella', 'urea'].includes(a)))
        .map((s) => s.productId),
    );
    if (activeProducts.size > 2) {
      out.push({
        code: 'too_many_actives_onboarding',
        message: 'Maximum two actives during onboarding, regardless of concern count.',
        productIds: [...activeProducts],
      });
    }
  }

  return out;
}
