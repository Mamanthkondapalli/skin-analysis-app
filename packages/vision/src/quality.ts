import { luma } from './color';
import { rasterizePolygon, regionPolygons } from './geometry';
import {
  CaptureMetadata,
  FaceLandmarks,
  QualityIssue,
  QualityReport,
  RawImage,
} from './types';

export interface CaptureContext {
  deviceModel: string;
  flashOn: boolean;
  timeOfDayHour: number;
}

/**
 * Gate a capture before any measurement. Every rejection carries a
 * user-facing message — the empty/error state is a first-class screen.
 */
export function assessQuality(
  image: RawImage,
  lm: FaceLandmarks,
  ctx: CaptureContext,
): QualityReport {
  const issues: QualityIssue[] = [];
  const polys = regionPolygons(lm);
  const face = rasterizePolygon(polys.fullFace, image.width, image.height);

  let sum = 0;
  let clipped = 0;
  const lumas = new Float32Array(face.length);
  for (let k = 0; k < face.length; k++) {
    const i = face[k] * 4;
    const l = luma(image.data[i], image.data[i + 1], image.data[i + 2]);
    lumas[k] = l;
    sum += l;
    if (image.data[i] >= 250 && image.data[i + 1] >= 250 && image.data[i + 2] >= 250) {
      clipped++;
    }
  }
  const mean = face.length ? sum / face.length : 0;

  if (mean < 60) {
    issues.push({ code: 'too_dark', message: 'Move to better lighting — the image is too dark to measure.' });
  } else if (mean > 215) {
    issues.push({ code: 'too_bright', message: 'The image is overexposed. Step away from direct light.' });
  }
  if (face.length > 0 && clipped / face.length > 0.05) {
    issues.push({ code: 'clipped_highlights', message: 'Strong glare on the face. Turn off flash or face away from the light source.' });
  }

  const blur = laplacianVariance(image, lm);
  if (blur < 25) {
    issues.push({ code: 'blurry', message: 'Hold still — the photo is blurred.' });
  }

  const eyeMidL = mid(lm.leftEyeOuter, lm.leftEyeInner);
  const eyeMidR = mid(lm.rightEyeOuter, lm.rightEyeInner);
  const dl = dist(eyeMidL, lm.noseTip);
  const dr = dist(eyeMidR, lm.noseTip);
  const yawProxy = Math.abs(dl - dr) / Math.max(dl, dr, 1);
  if (yawProxy > 0.22) {
    issues.push({ code: 'face_turned', message: 'Face the camera straight on.' });
  }

  const rollDegrees =
    (Math.atan2(eyeMidR.y - eyeMidL.y, eyeMidR.x - eyeMidL.x) * 180) / Math.PI;
  if (Math.abs(rollDegrees) > 10) {
    issues.push({ code: 'face_tilted', message: 'Keep your head level.' });
  }

  const faceW = lm.faceRight.x - lm.faceLeft.x;
  if (faceW < image.width * 0.3) {
    issues.push({ code: 'face_too_small', message: 'Move closer — your face should fill most of the frame.' });
  }

  const metadata: CaptureMetadata = {
    deviceModel: ctx.deviceModel,
    flashOn: ctx.flashOn,
    timeOfDayHour: ctx.timeOfDayHour,
    meanFaceLuma: mean,
    yawProxy,
    rollDegrees,
  };
  return { ok: issues.length === 0, issues, metadata };
}

/** Variance of a 4-neighbour Laplacian over the face box — sharpness proxy. */
export function laplacianVariance(image: RawImage, lm: FaceLandmarks): number {
  const x0 = Math.max(1, Math.round(lm.faceLeft.x));
  const x1 = Math.min(image.width - 2, Math.round(lm.faceRight.x));
  const y0 = Math.max(1, Math.round(lm.foreheadCenter.y));
  const y1 = Math.min(image.height - 2, Math.round(lm.chin.y));
  if (x1 <= x0 || y1 <= y0) return 0;
  const w = image.width;
  const lumaAt = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return luma(image.data[i], image.data[i + 1], image.data[i + 2]);
  };
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  const step = Math.max(1, Math.floor((x1 - x0) / 128));
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const lap =
        4 * lumaAt(x, y) -
        lumaAt(x - 1, y) -
        lumaAt(x + 1, y) -
        lumaAt(x, y - 1) -
        lumaAt(x, y + 1);
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  if (n === 0) return 0;
  const meanLap = sum / n;
  return sumSq / n - meanLap * meanLap;
}

function mid(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Matched-condition gate for re-scans (M3 uses this; defined here because it
 * is a pure function of two CaptureMetadata values).
 */
export function conditionsMatch(
  baseline: CaptureMetadata,
  current: CaptureMetadata,
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (baseline.flashOn !== current.flashOn) reasons.push('Flash setting differs from your baseline scan.');
  if (Math.abs(baseline.meanFaceLuma - current.meanFaceLuma) > 40) reasons.push('Lighting differs too much from your baseline scan.');
  if (Math.abs(baseline.yawProxy - current.yawProxy) > 0.15) reasons.push('Head angle differs from your baseline scan.');
  if (baseline.deviceModel !== current.deviceModel) reasons.push('This scan was taken on a different device than your baseline.');
  const hourGap = Math.abs(baseline.timeOfDayHour - current.timeOfDayHour);
  if (Math.min(hourGap, 24 - hourGap) > 4) reasons.push('Scan at a similar time of day to your baseline for a fair comparison.');
  return { ok: reasons.length === 0, reasons };
}
