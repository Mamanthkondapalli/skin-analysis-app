import { AttributeVector, ConcernScore } from '@skin/vision';
import catalogJson from '../data/catalog.json';
import { Catalog } from '../src/catalog';
import { recommend } from '../src/recommend';
import { deriveSkinType } from '../src/skinType';

const catalog = catalogJson as unknown as Catalog;

const cs = (score: number, confidence = 0.9): ConcernScore => ({ score, confidence, raw: score });

const vector = (over: Partial<Record<string, ConcernScore>> = {}, ita = 45): AttributeVector => ({
  oiliness: cs(20),
  dryness: cs(20),
  redness: cs(20),
  hyperpigmentation: cs(20),
  pores: cs(20),
  fineLines: cs(20),
  acne: cs(20),
  itaDegrees: ita,
  timestamp: '2026-08-07T12:00:00Z',
  ...(over as Partial<AttributeVector>),
});

describe('catalog integrity', () => {
  it('has 150+ products with every routine slot covered', () => {
    expect(catalog.products.length).toBeGreaterThanOrEqual(150);
    for (const slot of ['cleanse', 'treat', 'moisturise', 'spf']) {
      expect(catalog.products.some((p) => p.slot === slot)).toBe(true);
    }
  });

  it('carries ODbL attribution', () => {
    expect(catalog.attribution).toMatch(/Open Beauty Facts/);
    expect(catalog.license).toMatch(/ODbL/);
  });
});

describe('recommend', () => {
  it('targets the highest-scoring concern with a relevant product and traceable rationale', () => {
    const rec = recommend(vector({ acne: cs(75) }), catalog);
    expect(rec.primaryConcerns[0].concern).toBe('acne');
    const picks = rec.productsByConcern['acne'];
    expect(picks.length).toBeGreaterThan(0);
    expect(picks[0].rationale).toMatch(/measured 75\/100/);
  });

  it('builds a baseline routine with SPF always present in AM', () => {
    const rec = recommend(vector(), catalog);
    const spf = rec.routine.find((s) => s.slot === 'spf');
    expect(spf).toBeDefined();
    expect(spf!.time).toBe('am');
    expect(spf!.frequencyPerWeek).toBe(7);
  });

  it('adds at most one treat step for onboarding', () => {
    const rec = recommend(vector({ acne: cs(80), oiliness: cs(70), fineLines: cs(65) }), catalog);
    expect(rec.routine.filter((s) => s.slot === 'treat').length).toBeLessThanOrEqual(1);
  });

  it('produces a conflict-free starter routine', () => {
    const rec = recommend(vector({ fineLines: cs(70) }), catalog);
    expect(rec.violations).toEqual([]);
  });

  it('skips glycolic acid for deep skin tones and says why', () => {
    const rec = recommend(vector({ hyperpigmentation: cs(70) }, -10), catalog);
    const picks = rec.routine.filter((s) => s.slot === 'treat');
    for (const s of picks) {
      expect(s.ingredientRequirement).not.toMatch(/Glycolic/);
    }
    expect(rec.toneNotes.length).toBeGreaterThan(0);
  });

  it('excludes low-confidence concerns from action and reports them', () => {
    const rec = recommend(vector({ redness: cs(90, 0.1) }), catalog);
    expect(rec.lowConfidence).toContain('redness');
    expect(rec.primaryConcerns.map((c) => c.concern)).not.toContain('redness');
  });
});

describe('skin type derivation (Baumann axes as rules)', () => {
  it('maps high oiliness + high dryness to combination', () => {
    expect(deriveSkinType(vector({ oiliness: cs(70), dryness: cs(60) })).oilDry).toBe('combination');
  });

  it('maps high redness to sensitive', () => {
    expect(deriveSkinType(vector({ redness: cs(70) })).sensitivity).toBe('sensitive');
  });

  it('maps low everything to balanced/resistant', () => {
    const t = deriveSkinType(vector());
    expect(t.oilDry).toBe('balanced');
    expect(t.sensitivity).toBe('resistant');
  });
});
