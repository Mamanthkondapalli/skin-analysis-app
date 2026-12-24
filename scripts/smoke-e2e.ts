/** Deterministic product-session integration smoke, using the app's real entry point. */
import assert from 'node:assert/strict';
import { syntheticFace, QualityIssue } from '../packages/vision/src';
import { Catalog } from '../packages/knowledge/src';
import catalogJson from '../packages/knowledge/data/catalog.json';
import { createSampleScan, runScanSession } from '../app/src/scanSession';

const catalog = catalogJson as unknown as Catalog;
const ctx = { deviceModel: 'smoke', flashOn: false, timeOfDayHour: 12 };
const timestamp = '2026-01-01T12:00:00.000Z';

const sample = runScanSession(createSampleScan(), ctx, timestamp, catalog);
assert.equal(sample.name, 'results');
assert.deepEqual(
  runScanSession(createSampleScan(), ctx, timestamp, catalog),
  sample,
  'The seeded sample should produce the same session with fixed metadata',
);
assert.equal(sample.attributes.timestamp, timestamp);
for (const concern of ['oiliness', 'dryness', 'redness', 'hyperpigmentation', 'pores', 'fineLines', 'acne'] as const) {
  const measured = sample.attributes[concern];
  assert.ok(Number.isFinite(measured.score) && measured.score >= 0 && measured.score <= 100, concern);
  assert.ok(Number.isFinite(measured.confidence) && measured.confidence >= 0 && measured.confidence <= 1, concern);
}
assert.equal(sample.recommendation.violations.length, 0);
assert.ok(sample.recommendation.routine.length >= 5);
assert.ok(sample.recommendation.routine.every((step) => step.rationale.trim().length > 0));
console.log('sample: RESULTS; stable output, valid scores, traceable routine and no rule conflicts');

// A rejected capture must never even access the recommendation catalog.
const inaccessibleCatalog = {
  get products(): never {
    throw new Error('Catalog was accessed after capture rejection');
  },
} as Catalog;

// A localized clipped patch on a normally lit image distinguishes glare
// rejection from whole-frame overexposure.
const glare = syntheticFace({ texture: 0.4 });
for (let y = 70; y < 145; y++) {
  for (let x = 100; x < 150; x++) {
    const i = (y * glare.width + x) * 4;
    glare.data[i] = glare.data[i + 1] = glare.data[i + 2] = 255;
  }
}

const rejected: Array<[string, ReturnType<typeof syntheticFace>, QualityIssue['code']]> = [
  ['dark', syntheticFace({ skin: [30, 30, 30], texture: 0.4 }), 'too_dark'],
  ['bright', syntheticFace({ skin: [230, 230, 230], texture: 0.2 }), 'too_bright'],
  ['glare', glare, 'clipped_highlights'],
  ['blur', syntheticFace({ texture: 0 }), 'blurry'],
];

for (const [scenario, image, issue] of rejected) {
  const result = runScanSession(image, ctx, timestamp, inaccessibleCatalog);
  assert.equal(result.name, 'retake', scenario);
  assert.deepEqual(result.quality.issues.map((entry) => entry.code), [issue], scenario);
  assert.ok(result.quality.issues.every((entry) => entry.message.length > 10), scenario);
  assert.equal(result.quality.ok, false, scenario);
  assert.ok(!('attributes' in result) && !('recommendation' in result), scenario);
  console.log(`${scenario}: RETAKE (${result.quality.issues.map((entry) => entry.code).join(', ')}); no scores or recommendations`);
}

console.log('SCAN SESSION SMOKE PASS: 1 accepted and 4 rejected synthetic checks');
