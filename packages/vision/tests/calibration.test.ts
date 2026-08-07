import { assessChange, computeSigma } from '../src/calibration';
import { templateLandmarks } from '../src/landmarker';
import { measureAll } from '../src/pipeline';
import { syntheticFace } from '../src/synthetic';
import { AttributeVector } from '../src/types';

const ctx = { deviceModel: 'test', flashOn: false, timeOfDayHour: 12 };

function scan(exposure: number, seed: number): AttributeVector {
  const img = syntheticFace({ texture: 0.3, shine: 0.2, exposure, seed });
  const lm = templateLandmarks(img.width, img.height);
  return measureAll(img, lm, ctx, '2026-08-07T12:00:00Z').attributes;
}

describe('calibration study math', () => {
  // Same synthetic face under varied exposure/noise seeds = the study design.
  const scans = [0.9, 0.95, 1.0, 1.05, 1.1].flatMap((e) =>
    [1, 2, 3].map((s) => scan(e, s)),
  );
  const sigma = computeSigma(scans);

  it('produces a finite σ per concern', () => {
    for (const v of Object.values(sigma)) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('reports sub-σ deltas as not measurable', () => {
    const reports = assessChange(scans[0], scans[1], sigma);
    for (const r of reports) {
      if (Math.abs(r.delta) <= r.sigma) expect(r.measurable).toBe(false);
    }
  });

  it('reports a real change as measurable when it clears σ', () => {
    const before = scan(1.0, 7);
    const afterImg = syntheticFace({ texture: 0.3, shine: 0.9, exposure: 1.0, seed: 7 });
    const after = measureAll(
      afterImg,
      templateLandmarks(afterImg.width, afterImg.height),
      ctx,
      '2026-09-07T12:00:00Z',
    ).attributes;
    const oil = assessChange(before, after, sigma).find((r) => r.concern === 'oiliness')!;
    expect(Math.abs(oil.delta)).toBeGreaterThan(0);
    if (Math.abs(oil.delta) > oil.sigma) expect(oil.measurable).toBe(true);
  });

  it('always attaches a confidence band', () => {
    const reports = assessChange(scans[0], scans[2], sigma);
    for (const r of reports) expect(r.band).toBeCloseTo(1.96 * r.sigma, 1);
  });
});
