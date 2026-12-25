/** Deterministic product-session integration smoke, using the app's real entry point. */
import assert from 'node:assert/strict';
import * as jpeg from 'jpeg-js';
import { syntheticFace, QualityIssue } from '../packages/vision/src';
import { Catalog } from '../packages/knowledge/src';
import catalogJson from '../packages/knowledge/data/catalog.json';
import { createSampleScan, runScanSession } from '../app/src/scanSession';
import { attemptCameraCapture, runScanAttempt } from '../app/src/scanAttempt';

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


// Exercise the same acquisition/decode/session failure boundary used by Expo.
async function verifyRecovery() {
  assert.deepEqual(await attemptCameraCapture(async () => undefined),
    { name: 'error', code: 'capture_failed' });
  assert.deepEqual(await attemptCameraCapture(async () => ({ base64: '  ' })),
    { name: 'error', code: 'capture_failed' });
  assert.deepEqual(await attemptCameraCapture(async () => { throw new Error('private camera detail'); }),
    { name: 'error', code: 'capture_failed' });

  for (const base64 of ['', 'not-a-jpeg']) {
    assert.deepEqual(runScanAttempt({ kind: 'camera', base64 }, ctx, timestamp, inaccessibleCatalog),
      { name: 'error', code: 'invalid_capture' });
  }
  assert.deepEqual(runScanAttempt({ kind: 'sample' }, ctx, timestamp, inaccessibleCatalog),
    { name: 'error', code: 'scan_failed' });
  assert.deepEqual(runScanAttempt({ kind: 'sample' }, ctx, timestamp, catalog), sample);

  const encoded = (image: ReturnType<typeof syntheticFace>) =>
    Buffer.from(jpeg.encode({
      width: image.width, height: image.height, data: Buffer.from(image.data),
    }, 100).data).toString('base64');

  const jpegBase64 = encoded(createSampleScan());
  const camera = await attemptCameraCapture(async () => ({ base64: jpegBase64 }));
  assert.deepEqual(camera, { name: 'captured', base64: jpegBase64 });
  const accepted = runScanAttempt({ kind: 'camera', base64: jpegBase64 }, ctx, timestamp, catalog);
  assert.equal(accepted.name, 'results', 'decoded synthetic sample should reach results');

  const dark = runScanAttempt(
    { kind: 'camera', base64: encoded(syntheticFace({ skin: [30, 30, 30], texture: 0.4 })) },
    ctx, timestamp, inaccessibleCatalog,
  );
  assert.equal(dark.name, 'retake');
  assert.ok(dark.quality.issues.some((issue) => issue.code === 'too_dark'));
  assert.ok(!('attributes' in dark) && !('recommendation' in dark));
  console.log('RECOVERY SMOKE PASS: camera reject/missing/empty, decode errors, scan failure, sample/valid JPEG and quality retake');
}

void verifyRecovery().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
