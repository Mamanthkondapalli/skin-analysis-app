import { templateLandmarks } from '../src/landmarker';
import { assessQuality, conditionsMatch } from '../src/quality';
import { syntheticFace } from '../src/synthetic';
import { CaptureMetadata } from '../src/types';
import { measureAll, measureGated } from '../src/pipeline';
import * as normalize from '../src/normalize';

const ctx = { deviceModel: 'test', flashOn: false, timeOfDayHour: 12 };

describe('quality gate', () => {
  it('passes a well-lit textured face', () => {
    const img = syntheticFace({ texture: 0.3 });
    const q = assessQuality(img, templateLandmarks(img.width, img.height), ctx);
    expect(q.issues.map((i) => i.code)).not.toContain('too_dark');
    expect(q.issues.map((i) => i.code)).not.toContain('too_bright');
  });

  it('rejects a dark capture with a user-facing message', () => {
    const img = syntheticFace({ exposure: 0.15 });
    const q = assessQuality(img, templateLandmarks(img.width, img.height), ctx);
    expect(q.ok).toBe(false);
    const issue = q.issues.find((i) => i.code === 'too_dark');
    expect(issue).toBeDefined();
    expect(issue!.message.length).toBeGreaterThan(10);
  });

  it('flags a blurred (featureless) capture', () => {
    const img = syntheticFace({ texture: 0 });
    const q = assessQuality(img, templateLandmarks(img.width, img.height), ctx);
    expect(q.issues.map((i) => i.code)).toContain('blurry');
  });
});

describe('matched-condition gating', () => {
  const base: CaptureMetadata = {
    deviceModel: 'Pixel 9',
    flashOn: false,
    timeOfDayHour: 9,
    meanFaceLuma: 140,
    yawProxy: 0.02,
    rollDegrees: 1,
  };

  it('accepts a re-scan under matching conditions', () => {
    expect(conditionsMatch(base, { ...base, meanFaceLuma: 150 }).ok).toBe(true);
  });

  it('rejects a re-scan with very different lighting', () => {
    const r = conditionsMatch(base, { ...base, meanFaceLuma: 60 });
    expect(r.ok).toBe(false);
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it('rejects a re-scan from a different device', () => {
    expect(conditionsMatch(base, { ...base, deviceModel: 'iPhone 15' }).ok).toBe(false);
  });

  it('rejects a night re-scan of a morning baseline', () => {
    expect(conditionsMatch(base, { ...base, timeOfDayHour: 22 }).ok).toBe(false);
  });
});


describe('product measurement gating', () => {
  const timestamp = '2026-01-01T12:00:00.000Z';

  it('returns retake without invoking white balance on invalid captures', () => {
    const img = syntheticFace({ exposure: 0.15 });
    const whiteBalance = jest.spyOn(normalize, 'estimateWhiteBalance');
    try {
      const result = measureGated(img, templateLandmarks(img.width, img.height), ctx, timestamp);
      expect(result.kind).toBe('retake');
      expect(result.quality.ok).toBe(false);
      expect(result).not.toHaveProperty('attributes');
      expect(whiteBalance).not.toHaveBeenCalled();
    } finally {
      whiteBalance.mockRestore();
    }
  });

  it('preserves the diagnostic measurements for valid captures', () => {
    const img = syntheticFace({ texture: 0.4, shine: 0.35, redness: 0.5, lesions: 3, darkPatches: 4, seed: 7 });
    const lm = templateLandmarks(img.width, img.height);
    expect(measureGated(img, lm, ctx, timestamp)).toEqual({
      kind: 'accepted',
      ...measureAll(img, lm, ctx, timestamp),
    });
  });
});
