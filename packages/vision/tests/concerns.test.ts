import { templateLandmarks } from '../src/landmarker';
import { measureAll } from '../src/pipeline';
import { syntheticFace } from '../src/synthetic';
import { AttributeVector, Concern } from '../src/types';

const ctx = { deviceModel: 'test', flashOn: false, timeOfDayHour: 12 };

function scan(opts: Parameters<typeof syntheticFace>[0]): AttributeVector {
  const img = syntheticFace(opts);
  const lm = templateLandmarks(img.width, img.height);
  return measureAll(img, lm, ctx, '2026-08-07T12:00:00Z').attributes;
}

function expectMonotonic(concern: Concern, low: AttributeVector, high: AttributeVector) {
  expect(high[concern].score).toBeGreaterThan(low[concern].score);
}

describe('concern measurements respond monotonically to injected features', () => {
  it('oiliness rises with shine', () => {
    expectMonotonic('oiliness', scan({}), scan({ shine: 0.8 }));
  });

  it('redness rises with cheek redness', () => {
    expectMonotonic('redness', scan({}), scan({ redness: 0.9 }));
  });

  it('hyperpigmentation rises with dark patches', () => {
    expectMonotonic('hyperpigmentation', scan({}), scan({ darkPatches: 10 }));
  });

  it('pores score rises with texture', () => {
    expectMonotonic('pores', scan({}), scan({ texture: 0.9 }));
  });

  it('fine lines score rises with drawn lines', () => {
    expectMonotonic('fineLines', scan({}), scan({ lines: 6 }));
  });

  it('acne score rises with lesions', () => {
    expectMonotonic('acne', scan({}), scan({ lesions: 8 }));
  });

  it('dryness rises with flakes', () => {
    expectMonotonic('dryness', scan({}), scan({ flakes: 0.8 }));
  });
});

describe('acne detector', () => {
  it('does not count diffuse cheek redness as lesions', () => {
    const clean = scan({ redness: 0.9 });
    const spotty = scan({ lesions: 8 });
    expect(spotty.acne.score).toBeGreaterThan(clean.acne.score);
  });
});

describe('attribute vector shape', () => {
  it('returns scores in [0,100] and confidence in [0,1] for every concern', () => {
    const v = scan({ shine: 0.4, redness: 0.4, lesions: 3 });
    const concerns: Concern[] = [
      'oiliness', 'dryness', 'redness', 'hyperpigmentation', 'pores', 'fineLines', 'acne',
    ];
    for (const c of concerns) {
      expect(v[c].score).toBeGreaterThanOrEqual(0);
      expect(v[c].score).toBeLessThanOrEqual(100);
      expect(v[c].confidence).toBeGreaterThanOrEqual(0);
      expect(v[c].confidence).toBeLessThanOrEqual(1);
    }
    expect(typeof v.itaDegrees).toBe('number');
  });
});
