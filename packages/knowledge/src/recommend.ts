import { AttributeVector, Concern, toneClass } from '@skin/vision';
import { Catalog, Product } from './catalog';
import { checkRoutine, RoutineStepInput, Violation } from './conflicts';
import { Active, activeById, activesForConcern } from './kb';
import { rankForConcern } from './ranking';
import { deriveSkinType, SkinType } from './skinType';

export interface RecommendedProduct {
  product: Product;
  score: number;
  /** Traceable reason — which measured concern and which active earned the pick. */
  rationale: string;
}

export interface RoutineStep {
  slot: 'cleanse' | 'treat' | 'hydrate' | 'moisturise' | 'spf';
  time: 'am' | 'pm';
  product: Product | null;
  ingredientRequirement: string;
  frequencyPerWeek: number;
  rationale: string;
}

export interface Recommendation {
  skinType: SkinType;
  primaryConcerns: Array<{ concern: Concern; score: number; confidence: number }>;
  productsByConcern: Record<string, RecommendedProduct[]>;
  routine: RoutineStep[];
  violations: Violation[];
  toneNotes: string[];
  /** Concerns whose confidence was too low to act on — reported, not hidden. */
  lowConfidence: Concern[];
}

const MEASURED: Concern[] = [
  'oiliness', 'dryness', 'redness', 'hyperpigmentation', 'pores', 'fineLines', 'acne',
];

const CONFIDENCE_FLOOR = 0.35;
const CONCERN_FLOOR = 40;

/**
 * Attributes → recommendation. Rules only; nothing generative. The vision
 * model never touches products, and every pick names the measurement that
 * caused it.
 */
export function recommend(
  attributes: AttributeVector,
  catalog: Catalog,
  opts: { priceTier?: 1 | 2 | 3 | null } = {},
): Recommendation {
  const skinType = deriveSkinType(attributes);
  const tone = toneClass(attributes.itaDegrees);
  const deepTone = tone === 'tan' || tone === 'brown' || tone === 'dark';

  const lowConfidence = MEASURED.filter(
    (c) => attributes[c].confidence < CONFIDENCE_FLOOR,
  );
  const actionable = MEASURED.filter((c) => !lowConfidence.includes(c));

  const primaryConcerns = actionable
    .map((concern) => ({
      concern,
      score: attributes[concern].score,
      confidence: attributes[concern].confidence,
    }))
    .filter((c) => c.score >= CONCERN_FLOOR)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const toneNotes: string[] = [];
  const pickActive = (concern: Concern): Active | undefined => {
    const candidates = activesForConcern(concern).filter((a) => {
      // SPF has its own mandatory slot; it is never the "treat" active.
      if (a.id === 'sunscreen') return false;
      if (deepTone && a.id === 'glycolic_acid') {
        toneNotes.push(
          'Glycolic acid skipped: azelaic or lactic acid carry lower post-inflammatory pigmentation risk for deeper skin tones.',
        );
        return false;
      }
      return true;
    });
    return candidates[0];
  };

  const productsByConcern: Record<string, RecommendedProduct[]> = {};
  for (const { concern, score } of primaryConcerns) {
    const ranked = rankForConcern(catalog.products, concern, opts.priceTier ?? null).slice(0, 5);
    productsByConcern[concern] = ranked.map(({ product, score: s }) => {
      const active = product.actives
        .map((id) => activeById.get(id))
        .find((a) => a?.concerns.includes(concern));
      return {
        product,
        score: s,
        rationale: `Your ${label(concern)} measured ${Math.round(score)}/100; ${active?.name ?? 'its formula'} has ${active ? evidenceWord(active.evidenceWeight) : 'supportive'} evidence for this concern.`,
      };
    });
  }

  const routine = buildStarterRoutine(attributes, primaryConcerns.map((c) => c.concern), catalog, pickActive);
  const violations = checkRoutine(
    routine
      .filter((s) => s.product)
      .map(
        (s): RoutineStepInput => ({
          productId: s.product!.id,
          actives: s.product!.actives,
          time: s.time,
          frequency: s.frequencyPerWeek,
        }),
      ),
    { onboarding: true },
  );

  return { skinType, primaryConcerns, productsByConcern, routine, violations, toneNotes, lowConfidence };
}

/** AM cleanse→treat→hydrate→moisturise→SPF; PM mirrors with treat slot. */
function buildStarterRoutine(
  attributes: AttributeVector,
  concerns: Concern[],
  catalog: Catalog,
  pickActive: (c: Concern) => Active | undefined,
): RoutineStep[] {
  const HARSH = ['salicylic_acid', 'glycolic_acid', 'lactic_acid', 'retinol', 'adapalene', 'benzoyl_peroxide'];
  const bySlot = (slot: Product['slot'], activeId?: string): Product | null => {
    // Baseline staples must be daily-safe: no exfoliants or retinoids hiding
    // in a cleanser or moisturiser formula.
    const pool = catalog.products.filter(
      (p) => p.slot === slot && !p.actives.some((a) => HARSH.includes(a)),
    );
    if (activeId) {
      const withActive = pool.filter((p) => p.actives.includes(activeId));
      if (withActive.length) return withActive[0];
    }
    return pool[0] ?? null;
  };

  const steps: RoutineStep[] = [
    step('cleanse', 'am', bySlot('cleanse'), 'gentle non-stripping cleanser', 7, 'Baseline phase: cleanser, moisturiser, SPF only for weeks 1–2.'),
    step('moisturise', 'am', bySlot('moisturise'), 'barrier-supporting moisturiser', 7, 'Baseline phase staple.'),
    step('spf', 'am', bySlot('spf', 'sunscreen'), 'broad-spectrum SPF 30+', 7, 'SPF is never optional; it also protects treatment progress.'),
    step('cleanse', 'pm', bySlot('cleanse'), 'gentle non-stripping cleanser', 7, 'Baseline phase staple.'),
    step('moisturise', 'pm', bySlot('moisturise'), 'barrier-supporting moisturiser', 7, 'Baseline phase staple.'),
  ];

  // First active only — ramp-up schedule introduces it at week 3, 2×/week PM.
  const top = concerns[0];
  if (top) {
    const active = pickActive(top);
    if (active) {
      const product = catalog.products
        .filter((p) => p.slot === 'treat' && p.actives.includes(active.id))
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0];
      steps.push(
        step(
          'treat',
          active.amOnly || active.amPreferred ? 'am' : 'pm',
          product ?? null,
          `${active.name} ${active.concentrationRange}`,
          2,
          `Introduced at week 3 for ${label(top)} (measured ${Math.round(attributes[top].score)}/100). ${active.introSchedule}.`,
        ),
      );
    }
  }
  return steps;
}

function step(
  slot: RoutineStep['slot'],
  time: RoutineStep['time'],
  product: Product | null,
  ingredientRequirement: string,
  frequencyPerWeek: number,
  rationale: string,
): RoutineStep {
  return { slot, time, product, ingredientRequirement, frequencyPerWeek, rationale };
}

function label(c: Concern): string {
  const map: Record<Concern, string> = {
    oiliness: 'oiliness',
    dryness: 'dryness',
    redness: 'redness',
    hyperpigmentation: 'tone unevenness',
    pores: 'pore visibility',
    fineLines: 'fine lines',
    acne: 'blemish activity',
  };
  return map[c];
}

function evidenceWord(w: number): string {
  if (w >= 0.9) return 'strong clinical';
  if (w >= 0.7) return 'good clinical';
  return 'moderate';
}
