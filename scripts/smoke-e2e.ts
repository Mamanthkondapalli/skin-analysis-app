/** Deterministic product-session integration smoke, using the app's real entry point. */
import assert from 'node:assert/strict';
import * as jpeg from 'jpeg-js';
import { syntheticFace, QualityIssue } from '../packages/vision/src';
import { Catalog } from '../packages/knowledge/src';
import catalogJson from '../packages/knowledge/data/catalog.json';
import { createSampleScan, runScanSession } from '../app/src/scanSession';
import { attemptCameraCapture, runScanAttempt, type ScanSource } from '../app/src/scanAttempt';

import { createScanFlow } from '../app/src/scanFlow';
import { createCameraPreview, createCaptureGate, type PreviewPhase } from '../app/src/cameraPreview';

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
  // Browser capture is a JPEG data URL, not a raw native base64 payload.
  const webJpeg = `data:image/jpeg;base64,${jpegBase64}`;
  assert.deepEqual(runScanAttempt({ kind: 'camera', base64: webJpeg }, ctx, timestamp, catalog), accepted);
  assert.deepEqual(runScanAttempt({ kind: 'camera', base64: jpegBase64.replace(/=+$/, '') }, ctx, timestamp, catalog), accepted);
  assert.deepEqual(runScanAttempt({ kind: 'camera', base64: jpegBase64.replace(/.{76}/g, '$&\n') }, ctx, timestamp, catalog), accepted);
  for (const base64 of [
    `data:image/png;base64,${jpegBase64}`,
    `data:image/jpeg,${jpegBase64}`,
    `data:image/jpeg;base64,${Buffer.from('not jpeg').toString('base64')}`,
    'data:image/jpeg;base64,',
    `${jpegBase64.slice(0, 8)}!${jpegBase64.slice(8)}`,
    'A', 'AA===', 'AA=A',
  ]) {
    assert.deepEqual(runScanAttempt({ kind: 'camera', base64 }, ctx, timestamp, inaccessibleCatalog),
      { name: 'error', code: 'invalid_capture' });
  }
  console.log('JPEG FORMAT SMOKE PASS: native raw and web data URL match, malformed and incompatible payloads rejected');

  const dark = runScanAttempt(
    { kind: 'camera', base64: encoded(syntheticFace({ skin: [30, 30, 30], texture: 0.4 })) },
    ctx, timestamp, inaccessibleCatalog,
  );
  assert.equal(dark.name, 'retake');
  assert.ok(dark.quality.issues.some((issue) => issue.code === 'too_dark'));
  assert.ok(!('attributes' in dark) && !('recommendation' in dark));
  console.log('RECOVERY SMOKE PASS: camera reject/missing/empty, decode errors, scan failure, sample/valid JPEG and quality retake');
  await verifyCameraPreview(jpegBase64);
  const darkJpeg = encoded(syntheticFace({ skin: [30, 30, 30], texture: 0.4 }));
  verifyFlow(jpegBase64, darkJpeg);
  verifyCameraLifecycle(jpegBase64, darkJpeg);
}

// Use the exact preview controller consumed by CaptureScreen. Force canceled
// timers and late camera promises, without depending on wall-clock timing.
async function verifyCameraPreview(base64: string) {
  type Photo = { base64: string } | undefined;
  const fixture = (gate = createCaptureGate(), synchronousDeadline = false) => {
    const queue: Array<{ callback: () => void; cancelled: boolean }> = [];
    const deadlines: Array<{ callback: () => void; cancelled: boolean }> = [];
    const camera: Array<{ resolve: (photo: Photo) => void; reject: (error: Error) => void }> = [];
    const outcomes: unknown[] = [];
    const phases: PreviewPhase[] = [];
    const preview = createCameraPreview({
      takePicture: () => new Promise<Photo>((resolve, reject) => camera.push({ resolve, reject })),
      captureGate: gate,
      scheduleCaptureTimeout: callback => {
        const timer = { callback, cancelled: false };
        deadlines.push(timer);
        if (synchronousDeadline) callback();
        return () => { timer.cancelled = true; };
      },
      scheduleStartupTimeout: callback => {
        const timer = { callback, cancelled: false };
        queue.push(timer);
        return () => { timer.cancelled = true; };
      },
      onCaptured: photo => outcomes.push({ name: 'captured', base64: photo }),
      onFailed: code => outcomes.push({ name: 'error', code }),
      onBack: () => outcomes.push({ name: 'back' }),
    });
    preview.subscribe(() => phases.push(preview.getSnapshot()));
    preview.start();
    return { preview, queue, deadlines, camera, outcomes, phases, gate };
  };
  // Allow provider promise/finally and the gated result callback to settle.
  const drain = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  const good = fixture();
  good.preview.start();
  await good.preview.capture(); // ref/permission is not proof of readiness
  assert.equal(good.queue.length, 1);
  assert.equal(good.camera.length, 0);
  good.preview.onCameraReady();
  good.preview.onCameraReady();
  assert.ok(good.queue[0].cancelled);
  good.queue[0].callback(); // cancellation does not guarantee no callback
  assert.equal(good.preview.getSnapshot(), 'ready');
  const accepted = good.preview.capture();
  await good.preview.capture();
  assert.equal(good.camera.length, 1);
  assert.equal(good.deadlines.length, 1);
  assert.equal(good.gate.getSnapshot(), true);
  good.camera[0].resolve({ base64 });
  await accepted;
  assert.equal(good.gate.getSnapshot(), false);
  assert.ok(good.deadlines[0].cancelled);
  good.deadlines[0].callback();
  good.preview.onMountError();
  good.preview.onCameraReady();
  good.preview.back();
  assert.deepEqual(good.outcomes, [{ name: 'captured', base64 }]);
  assert.deepEqual(good.phases, ['ready', 'capturing', 'closed']);

  for (const signal of ['mount-error', 'timeout'] as const) {
    const bad = fixture();
    if (signal === 'mount-error') bad.preview.onMountError();
    else bad.queue[0].callback();
    bad.preview.onCameraReady();
    bad.preview.onMountError();
    bad.queue[0].callback();
    await bad.preview.capture();
    assert.equal(bad.camera.length, 0);
    assert.deepEqual(bad.outcomes, [{ name: 'error', code: 'camera_unavailable' }]);
    assert.equal(bad.preview.getSnapshot(), 'closed');
  }
  const early = fixture();
  early.preview.back();
  early.preview.onCameraReady();
  early.queue[0].callback();
  await early.preview.capture();
  assert.equal(early.camera.length, 0);
  assert.deepEqual(early.outcomes, [{ name: 'back' }]);

  for (const signal of ['back', 'mount-error', 'unmount'] as const) {
    const late = fixture();
    late.preview.onCameraReady();
    const pending = late.preview.capture();
    if (signal === 'back') late.preview.back();
    else if (signal === 'mount-error') late.preview.onMountError();
    else {
      late.preview.dispose();
      late.preview.start();
      late.queue[0].callback(); // a prior lifecycle's timer cannot fail the new one
      late.preview.onCameraReady();
    }
    // Terminal navigation resolves the UI capture promise immediately, not
    // after the SDK settles. A new preview cannot capture while it is busy.
    await pending;
    assert.equal(late.gate.getSnapshot(), true);
    assert.ok(late.deadlines[0].cancelled);
    if (signal === 'unmount') {
      await late.preview.capture();
      assert.equal(late.camera.length, 1);
    }
    late.camera[0].resolve({ base64 });
    await drain();
    assert.equal(late.gate.getSnapshot(), false);
    late.deadlines[0].callback();
    assert.deepEqual(late.outcomes, signal === 'back' ? [{ name: 'back' }] : signal === 'mount-error'
      ? [{ name: 'error', code: 'camera_unavailable' }] : []);
    if (signal === 'unmount') {
      assert.equal(late.preview.getSnapshot(), 'ready');
      const fresh = late.preview.capture();
      late.camera[1].reject(new Error('private camera failure'));
      await fresh;
      assert.deepEqual(late.outcomes, [{ name: 'error', code: 'capture_failed' }]);
    }
  }
  const absent = fixture();
  absent.preview.onCameraReady();
  const noPhoto = absent.preview.capture();
  absent.camera[0].resolve(undefined);
  await noPhoto;
  assert.deepEqual(absent.outcomes, [{ name: 'error', code: 'capture_failed' }]);
  console.log('PREVIEW SMOKE PASS: pre-ready/duplicate capture blocked, startup error/timeout, Back/unmount suppress late photo, fresh retry');

  // Both timeout + late success and timeout + late rejection, with an
  // independent controller sharing the same gate to model route remount.
  for (const settles of ['resolve', 'reject'] as const) {
    const old = fixture();
    old.preview.onCameraReady();
    const timed = old.preview.capture();
    old.deadlines[0].callback();
    await timed; // still no SDK completion
    assert.ok(old.deadlines[0].cancelled);
    assert.equal(old.gate.getSnapshot(), true);
    assert.deepEqual(old.outcomes, [{ name: 'error', code: 'capture_timeout' }]);
    assert.equal(old.preview.getSnapshot(), 'closed');
    old.deadlines[0].callback();
    old.preview.onMountError();
    old.preview.back();

    const retry = fixture(old.gate);
    retry.preview.onCameraReady();
    await retry.preview.capture();
    assert.equal(retry.camera.length, 0);
    assert.equal(retry.preview.getSnapshot(), 'ready');
    if (settles === 'resolve') old.camera[0].resolve({ base64 });
    else old.camera[0].reject(new Error('private late failure'));
    await drain();
    assert.equal(old.gate.getSnapshot(), false);
    assert.deepEqual(old.outcomes, [{ name: 'error', code: 'capture_timeout' }]);
    const fresh = retry.preview.capture();
    assert.equal(retry.camera.length, 1);
    old.deadlines[0].callback(); // stale callback cannot stop the new capture
    retry.camera[0].resolve({ base64 });
    await fresh;
    assert.ok(retry.deadlines[0].cancelled);
    assert.deepEqual(retry.outcomes, [{ name: 'captured', base64 }]);
  }
  const reentrant = fixture();
  reentrant.preview.onCameraReady();
  reentrant.gate.subscribe(() => { if (reentrant.gate.getSnapshot()) reentrant.preview.back(); });
  await reentrant.preview.capture();
  await drain();
  assert.equal(reentrant.camera.length, 0);
  assert.deepEqual(reentrant.outcomes, [{ name: 'back' }]);
  assert.equal(reentrant.gate.getSnapshot(), false);

  const immediate = fixture(createCaptureGate(), true);
  immediate.preview.onCameraReady();
  await immediate.preview.capture();
  assert.deepEqual(immediate.outcomes, [{ name: 'error', code: 'capture_timeout' }]);
  assert.equal(immediate.camera.length, 0);
  assert.ok(immediate.deadlines[0].cancelled);
  assert.equal(immediate.gate.getSnapshot(), false);
  console.log('CAPTURE DEADLINE SMOKE PASS: bounded terminal result, late success/rejection ignored, cross-preview gate, no overlapping provider calls, fresh capture after settlement');
}

// Same state controller as App.tsx, with an intentionally adversarial scheduler.
// All photos are synthetic; force a cancelled callback to run as if already queued.
function verifyFlow(goodJpeg: string, darkJpeg: string) {
  const queue: Array<{ callback: () => void; cancelled: boolean }> = [];
  let runs = 0;
  let failSample = false;
  const flow = createScanFlow({
    run: source => {
      runs++;
      return runScanAttempt(source, ctx, timestamp, failSample ? inaccessibleCatalog : catalog);
    },
    schedule: callback => {
      const job = { callback, cancelled: false };
      queue.push(job);
      return () => { job.cancelled = true; };
    },
  });
  const snapshot = flow.getSnapshot;
  const launch = () => {
    assert.equal(snapshot().name, 'consent');
    assert.ok(flow.dispatch(snapshot(), { type: 'agree' }));
    assert.equal(snapshot().name, 'capture');
    return snapshot();
  };
  const back = () => assert.ok(flow.dispatch(snapshot(), { type: 'back' }));
  const consent1 = snapshot();
  assert.equal(flow.dispatch(consent1, { type: 'back' }), false, 'native Back at consent should remain unhandled');
  const capture1 = launch();
  back();
  assert.equal(snapshot().name, 'consent');
  assert.equal(flow.dispatch(consent1, { type: 'demo' }), false);
  const capture2 = launch();
  assert.notEqual(capture1.revision, capture2.revision);
  assert.equal(flow.dispatch(capture1, { type: 'captured', base64: goodJpeg }), false);
  assert.equal(flow.dispatch(capture1, { type: 'capture_failed' }), false);
  assert.equal(flow.dispatch(capture1, { type: 'back' }), false);
  assert.equal(snapshot(), capture2);
  assert.equal(queue.length, 0);
  console.log('flow: stale consent/camera callbacks cannot act after returning to same route');

  assert.ok(flow.dispatch(capture2, { type: 'captured', base64: goodJpeg }));
  const processing1 = snapshot();
  assert.equal(processing1.name, 'processing');
  assert.deepEqual(Object.keys(processing1).sort(), ['name', 'retry', 'revision']);
  assert.equal(flow.dispatch(capture2, { type: 'captured', base64: goodJpeg }), false);
  assert.equal(queue.length, 1);
  back(); // Android hardware Back while waiting for the deferred CV callback
  assert.equal(snapshot().name, 'capture');
  assert.ok(queue[0].cancelled);
  assert.ok(flow.dispatch(snapshot(), { type: 'captured', base64: goodJpeg }));
  const processing2 = snapshot();
  assert.notEqual(processing1.revision, processing2.revision);
  queue[0].callback();
  assert.equal(runs, 0);
  assert.equal(snapshot(), processing2);
  assert.equal(flow.dispatch(processing1, { type: 'back' }), false);
  queue[1].callback();
  assert.equal(runs, 1);
  assert.equal(snapshot().name, 'results');
  const results1 = snapshot();
  assert.equal(results1.name === 'results' && results1.source, 'camera');
  queue[1].callback();
  assert.equal(runs, 1);
  assert.equal(snapshot(), results1);
  console.log('flow: Back discards pending preview; even forced late timer cannot replace new attempt');

  back(); // Start over from results
  assert.equal(snapshot().name, 'consent');
  assert.deepEqual(Object.keys(snapshot()).sort(), ['name', 'revision']);
  assert.ok(flow.dispatch(snapshot(), { type: 'demo' }));
  queue[2].callback();
  const results2 = snapshot();
  assert.equal(results2.name, 'results');
  assert.equal(results2.name === 'results' && results2.source, 'sample');
  assert.equal(flow.dispatch(results1, { type: 'next' }), false);
  assert.equal(flow.dispatch(results1, { type: 'back' }), false);
  assert.ok(flow.dispatch(results2, { type: 'next' }));
  const routine = snapshot();
  assert.equal(routine.name, 'routine');
  assert.equal(routine.name === 'routine' && routine.source, 'sample');
  back();
  assert.equal(snapshot().name, 'consent');
  console.log('flow: results discard removes session data; stale result actions cannot advance a new scan');

  const unavailable = launch();
  assert.ok(flow.dispatch(unavailable, { type: 'capture_failed', code: 'camera_unavailable' }));
  const previewError = snapshot();
  assert.equal(previewError.name, 'error');
  assert.equal(previewError.name === 'error' && previewError.code, 'camera_unavailable');
  assert.ok(flow.dispatch(previewError, { type: 'retry' }));
  const capture3 = snapshot();
  assert.equal(capture3.name, 'capture');
  assert.ok(flow.dispatch(capture3, { type: 'capture_failed' }));
  const acquisitionError = snapshot();
  assert.equal(acquisitionError.name, 'error');
  if (acquisitionError.name !== 'error') throw new Error('expected acquisition error');
  assert.equal(acquisitionError.code, 'capture_failed');
  assert.equal(acquisitionError.retry, 'capture');
  assert.ok(flow.dispatch(acquisitionError, { type: 'retry' }));
  const timingOut = snapshot();
  assert.ok(flow.dispatch(timingOut, { type: 'capture_failed', code: 'capture_timeout' }));
  const timeoutError = snapshot();
  assert.equal(timeoutError.name, 'error');
  if (timeoutError.name !== 'error') throw new Error('expected timeout error');
  assert.equal(timeoutError.code, 'capture_timeout');
  assert.equal(timeoutError.retry, 'capture');
  assert.ok(flow.dispatch(timeoutError, { type: 'retry' }));
  assert.equal(flow.dispatch(timingOut, { type: 'captured', base64: goodJpeg }), false);
  assert.ok(flow.dispatch(snapshot(), { type: 'captured', base64: 'not-a-jpeg' }));
  queue[3].callback();
  const decodeError = snapshot();
  assert.equal(decodeError.name, 'error');
  if (decodeError.name !== 'error') throw new Error('expected decode error');
  assert.equal(decodeError.code, 'invalid_capture');
  assert.equal(decodeError.retry, 'capture');
  assert.equal(flow.dispatch(acquisitionError, { type: 'retry' }), false);
  assert.equal(flow.dispatch(acquisitionError, { type: 'back' }), false);
  assert.ok(flow.dispatch(decodeError, { type: 'retry' }));
  assert.ok(flow.dispatch(snapshot(), { type: 'captured', base64: darkJpeg }));
  queue[4].callback();
  const retake = snapshot();
  assert.equal(retake.name, 'retake');
  assert.equal(retake.name === 'retake' && retake.source, 'camera');
  assert.ok(!('attributes' in retake) && !('recommendation' in retake));
  assert.ok(flow.dispatch(retake, { type: 'retry' }));
  assert.equal(snapshot().name, 'capture');
  assert.ok(flow.dispatch(snapshot(), { type: 'captured', base64: darkJpeg }));
  queue[5].callback();
  assert.equal(snapshot().name, 'retake');
  assert.equal(flow.dispatch(retake, { type: 'back' }), false);
  back();
  assert.equal(snapshot().name, 'consent');
  failSample = true;
  assert.ok(flow.dispatch(snapshot(), { type: 'demo' }));
  queue[6].callback();
  const sampleError = snapshot();
  assert.equal(sampleError.name, 'error');
  if (sampleError.name !== 'error') throw new Error('expected sample error');
  assert.equal(sampleError.code, 'scan_failed');
  assert.equal(sampleError.retry, 'consent');
  assert.ok(flow.dispatch(sampleError, { type: 'retry' }));
  assert.equal(snapshot().name, 'consent');
  failSample = false;
  console.log('flow: acquisition/decode/sample errors preserve source-specific retry; rejected images have no scores');

  assert.ok(flow.dispatch(snapshot(), { type: 'demo' }));
  const beforeDispose = runs;
  back(); // pending sample returns to consent, never runs
  assert.equal(snapshot().name, 'consent');
  assert.ok(queue[7].cancelled);
  queue[7].callback();
  assert.equal(runs, beforeDispose);
  assert.ok(flow.dispatch(snapshot(), { type: 'demo' }));
  const processing3 = snapshot();
  flow.dispose();
  assert.ok(queue[8].cancelled);
  assert.equal(flow.dispatch(processing3, { type: 'back' }), false);
  queue[8].callback();
  assert.equal(runs, beforeDispose);
  flow.activate();
  assert.equal(snapshot().name, 'consent');
  assert.ok(flow.dispatch(snapshot(), { type: 'demo' }));
  const processing4 = snapshot();
  queue[8].callback();
  assert.equal(snapshot(), processing4);
  assert.equal(runs, beforeDispose);
  queue[9].callback();
  assert.equal(snapshot().name, 'results');
  assert.equal(runs, beforeDispose + 1);
  console.log('flow: dispose/reactivate invalidates pending and old screen events');

  // A rejected sample must never take the real camera route without explicit consent.
  const rejectedSample = createScanFlow({
    run: () => runScanSession(rejected[0][1], ctx, timestamp, inaccessibleCatalog),
    schedule: callback => { callback(); return () => {}; },
  });
  assert.ok(rejectedSample.dispatch(rejectedSample.getSnapshot(), { type: 'demo' }));
  const sampleRetake = rejectedSample.getSnapshot();
  assert.equal(sampleRetake.name, 'retake');
  assert.equal(sampleRetake.name === 'retake' && sampleRetake.source, 'sample');
  assert.ok(!('attributes' in sampleRetake) && !('recommendation' in sampleRetake));
  assert.ok(rejectedSample.dispatch(sampleRetake, { type: 'retry' }));
  assert.deepEqual(Object.keys(rejectedSample.getSnapshot()).sort(), ['name', 'revision']);
  assert.equal(rejectedSample.getSnapshot().name, 'consent');
  console.log('flow: sample provenance remains sample through results/routine/rejection; retry cannot open camera');

  // Subscriber reentrancy on transition is safe: it can navigate away before
  // the preview is queued. A runner that navigates cannot publish stale output.
  let scheduled = false;
  const reentrant = createScanFlow({
    run: () => { throw new Error('must not run'); },
    schedule: () => { scheduled = true; return () => {}; },
  });
  const unsubscribe = reentrant.subscribe(() => {
    const state = reentrant.getSnapshot();
    if (state.name === 'processing') reentrant.dispatch(state, { type: 'back' });
  });
  assert.ok(reentrant.dispatch(reentrant.getSnapshot(), { type: 'demo' }));
  unsubscribe();
  assert.equal(scheduled, false);
  assert.equal(reentrant.getSnapshot().name, 'consent');

  let queued: () => void = () => { throw new Error('not queued'); };
  const duringRun = createScanFlow({
    run: (source: ScanSource) => {
      duringRun.dispatch(duringRun.getSnapshot(), { type: 'back' });
      return runScanAttempt(source, ctx, timestamp, catalog);
    },
    schedule: callback => { queued = callback; return () => {}; },
  });
  assert.ok(duringRun.dispatch(duringRun.getSnapshot(), { type: 'agree' }));
  assert.ok(duringRun.dispatch(duringRun.getSnapshot(), { type: 'captured', base64: goodJpeg }));
  queued();
  assert.equal(duringRun.getSnapshot().name, 'capture');

  const scheduleFailure = createScanFlow({
    run: () => { throw new Error('must not run'); },
    schedule: () => { throw new Error('private scheduler detail'); },
  });
  assert.ok(scheduleFailure.dispatch(scheduleFailure.getSnapshot(), { type: 'demo' }));
  const failure = scheduleFailure.getSnapshot();
  assert.equal(failure.name, 'error');
  if (failure.name !== 'error') throw new Error('expected scheduling error');
  assert.equal(failure.code, 'scan_failed');
  assert.equal(failure.retry, 'consent');
  assert.ok(!JSON.stringify(failure).includes('private scheduler detail'));
  console.log('FLOW SMOKE PASS: stale events/timers, source recovery, restart, disposal and reentrancy');
}

// Force an app interruption before/after dispatch, during queued processing
// and during a reentrant runner. The exact same controller is used by App.
function verifyCameraLifecycle(goodJpeg: string, darkJpeg: string) {
  const jobs: Array<{ callback: () => void; cancelled: boolean }> = [];
  let runs = 0;
  const flow = createScanFlow({
    cameraInitiallyActive: false, // initially backgrounded/unknown/unavailable
    run: source => {
      runs++;
      return runScanAttempt(source, ctx, timestamp, catalog);
    },
    schedule: callback => {
      const job = { callback, cancelled: false };
      jobs.push(job);
      return () => { job.cancelled = true; };
    },
  });
  const snapshot = flow.getSnapshot;
  const dispatch = (action: Parameters<typeof flow.dispatch>[1]) => flow.dispatch(snapshot(), action);
  const interrupted = () => {
    const stage = snapshot();
    assert.ok(stage.name === 'error');
    assert.equal(stage.code, 'camera_interrupted');
    assert.equal(stage.retry, 'capture');
    assert.deepEqual(Object.keys(stage).sort(), ['code', 'name', 'retry', 'revision']);
    assert.ok(!flow.canUseCamera(stage));
    return stage;
  };

  assert.ok(dispatch({ type: 'agree' }));
  const initiallyBlocked = interrupted();
  assert.ok(dispatch({ type: 'retry' }));
  assert.equal(snapshot(), initiallyBlocked, 'no retry while the app is inactive');
  flow.setCameraActive(true);
  assert.equal(snapshot(), initiallyBlocked, 'foreground must not launch a camera');
  assert.ok(dispatch({ type: 'retry' }));
  const first = snapshot();
  assert.ok(flow.canUseCamera(first));
  flow.setCameraActive(false);
  const previewBlocked = interrupted();
  assert.equal(flow.canUseCamera(first), false);
  assert.equal(flow.dispatch(first, { type: 'captured', base64: goodJpeg }), false);
  assert.equal(flow.dispatch(first, { type: 'capture_failed', code: 'camera_unavailable' }), false);
  flow.setCameraActive(false);
  assert.equal(snapshot(), previewBlocked, 'duplicate lifecycle signals are idempotent');
  flow.setCameraActive(true);
  assert.equal(snapshot(), previewBlocked);
  assert.ok(dispatch({ type: 'retry' }));
  const second = snapshot();
  assert.notEqual(second.revision, first.revision);
  assert.ok(flow.canUseCamera(second));
  assert.equal(flow.canUseCamera(first), false);
  assert.ok(dispatch({ type: 'captured', base64: goodJpeg }));
  const queued = snapshot();
  assert.equal(queued.name, 'processing');
  assert.deepEqual(Object.keys(queued).sort(), ['name', 'retry', 'revision']);
  flow.setCameraActive(false);
  const processingBlocked = interrupted();
  assert.ok(jobs[0].cancelled);
  jobs[0].callback(); // canceled timer still delivered
  assert.equal(runs, 0);
  assert.equal(snapshot(), processingBlocked);
  flow.setCameraActive(true);
  assert.equal(snapshot(), processingBlocked);
  assert.ok(dispatch({ type: 'retry' }));
  assert.ok(dispatch({ type: 'captured', base64: darkJpeg }));
  jobs[0].callback();
  assert.equal(runs, 0);
  jobs[1].callback();
  assert.equal(runs, 1);
  assert.equal(snapshot().name, 'retake');
  flow.setCameraActive(false);
  assert.equal(snapshot().name, 'retake');
  assert.ok(dispatch({ type: 'retry' }));
  interrupted();
  assert.ok(dispatch({ type: 'back' }));
  assert.equal(snapshot().name, 'consent');

  // A camera-free sample need not wait for or react to app activity.
  assert.ok(dispatch({ type: 'demo' }));
  const sampleProcessing = snapshot();
  flow.setCameraActive(true);
  flow.setCameraActive(false);
  assert.equal(snapshot(), sampleProcessing);
  jobs[2].callback();
  assert.equal(runs, 2);
  const sampleResult = snapshot();
  assert.equal(sampleResult.name, 'results');
  assert.equal(sampleResult.name === 'results' && sampleResult.source, 'sample');
  flow.setCameraActive(true);
  assert.equal(snapshot(), sampleResult);
  assert.ok(dispatch({ type: 'next' }));
  const sampleRoutine = snapshot();
  flow.setCameraActive(false);
  assert.equal(snapshot(), sampleRoutine);

  // Reentrant loss before the scheduled work is installed or while an
  // injected runner is executing must not expose a result.
  const beforeSchedule = createScanFlow({
    run: () => { throw new Error('must not run'); },
    schedule: () => { assert.fail('interrupt must prevent scheduling'); },
  });
  beforeSchedule.subscribe(() => {
    if (beforeSchedule.getSnapshot().name === 'processing') beforeSchedule.setCameraActive(false);
  });
  assert.ok(beforeSchedule.dispatch(beforeSchedule.getSnapshot(), { type: 'agree' }));
  assert.ok(beforeSchedule.dispatch(beforeSchedule.getSnapshot(), { type: 'captured', base64: goodJpeg }));
  assert.equal(beforeSchedule.getSnapshot().name, 'error');

  let callback: () => void = () => { assert.fail('not scheduled'); };
  const duringRun = createScanFlow({
    run: source => {
      duringRun.setCameraActive(false);
      return runScanAttempt(source, ctx, timestamp, catalog);
    },
    schedule: fn => { callback = fn; return () => {}; },
  });
  assert.ok(duringRun.dispatch(duringRun.getSnapshot(), { type: 'agree' }));
  assert.ok(duringRun.dispatch(duringRun.getSnapshot(), { type: 'captured', base64: goodJpeg }));
  callback();
  const terminal = duringRun.getSnapshot();
  assert.equal(terminal.name, 'error');
  assert.equal(terminal.name === 'error' && terminal.code, 'camera_interrupted');
  console.log('CAMERA LIFECYCLE SMOKE PASS: inactive entry/retry denied, preview and pending camera processing interrupted, late callbacks discarded, explicit fresh retry, sample unaffected');
}

void verifyRecovery().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
