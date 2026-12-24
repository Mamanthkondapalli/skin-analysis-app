import { detectAcne } from './acne';
import { itaDegrees, rgbToLab } from './color';
import {
  measureDryness,
  measureFineLines,
  measureHyperpigmentation,
  measureOiliness,
  measurePores,
  measureRedness,
} from './concerns';
import { regionMasks } from './geometry';
import { applyWhiteBalance, estimateWhiteBalance } from './normalize';
import { assessQuality, CaptureContext } from './quality';
import { mean } from './stats';
import {
  AttributeVector,
  ConcernScore,
  FaceLandmarks,
  QualityReport,
  RawImage,
  ScanResult,
} from './types';

/**
 * Unconditional measurement pass for calibration and diagnostic experiments.
 * Product-facing callers should use measureGated so invalid captures never
 * produce an AttributeVector. Both paths run entirely on-device.
 */
export function measureAll(
  image: RawImage,
  lm: FaceLandmarks,
  ctx: CaptureContext,
  timestamp: string,
): ScanResult {
  return measureWithQuality(image, lm, assessQuality(image, lm, ctx), timestamp);
}

export type GatedScanResult =
  | { kind: 'retake'; quality: QualityReport }
  | ({ kind: 'accepted' } & ScanResult);

/** Product path: evaluate capture quality once, before any concern measures. */
export function measureGated(
  image: RawImage,
  lm: FaceLandmarks,
  ctx: CaptureContext,
  timestamp: string,
): GatedScanResult {
  const quality = assessQuality(image, lm, ctx);
  if (!quality.ok) return { kind: 'retake', quality };
  return { kind: 'accepted', ...measureWithQuality(image, lm, quality, timestamp) };
}

function measureWithQuality(
  image: RawImage,
  lm: FaceLandmarks,
  quality: QualityReport,
  timestamp: string,
): ScanResult {
  const wb = estimateWhiteBalance(image, lm);
  const balanced = applyWhiteBalance(image, wb);
  const masks = regionMasks(lm, balanced);
  const w = balanced.width;

  // Confidence: capture quality × white-balance trust × pixel support.
  const qualityFactor = quality.ok ? 1 : Math.max(0.3, 1 - quality.issues.length * 0.2);
  const wbFactor = wb.confident ? 1 : 0.75;
  const conf = (pixels: number) =>
    Math.round(qualityFactor * wbFactor * Math.min(1, pixels / 2000) * 100) / 100;

  const withConf = (
    m: Pick<ConcernScore, 'raw' | 'score'>,
    pixels: number,
  ): ConcernScore => ({ ...m, confidence: conf(pixels) });

  const cheeks = [masks.leftCheek, masks.rightCheek];
  const cheekPx = cheeks.reduce((s, m) => s + m.indices.length, 0);
  const tzonePx = masks.tzone.indices.length + cheekPx;

  const oil = measureOiliness(balanced, [masks.tzone, ...cheeks]);
  const dry = measureDryness(balanced, [...cheeks, masks.perioral], w);
  const red = measureRedness(balanced, [...cheeks, masks.nose], masks.forehead);
  const hyper = measureHyperpigmentation(balanced, masks.fullFace, w);
  const pores = measurePores(balanced, [masks.nose, ...cheeks], w);
  const lines = measureFineLines(balanced, [masks.periorbital, masks.forehead], w);
  const acne = detectAcne(balanced, masks.fullFace, w);

  // ITA from the calibrated cheek patch (white-balanced).
  const Ls: number[] = [];
  const bs: number[] = [];
  for (const m of cheeks) {
    for (let k = 0; k < m.indices.length; k += 4) {
      const i = m.indices[k] * 4;
      const lab = rgbToLab(balanced.data[i], balanced.data[i + 1], balanced.data[i + 2]);
      Ls.push(lab.L);
      bs.push(lab.b);
    }
  }
  const ita = itaDegrees(mean(Ls), mean(bs));

  const attributes: AttributeVector = {
    oiliness: withConf(oil, tzonePx),
    dryness: withConf(dry, cheekPx + masks.perioral.indices.length),
    redness: withConf(red, cheekPx + masks.nose.indices.length),
    hyperpigmentation: withConf(hyper, masks.fullFace.indices.length),
    pores: withConf(pores, masks.nose.indices.length + cheekPx),
    fineLines: withConf(lines, masks.periorbital.indices.length + masks.forehead.indices.length),
    acne: withConf(acne, masks.fullFace.indices.length),
    itaDegrees: Math.round(ita * 10) / 10,
    timestamp,
  };
  return { attributes, quality };
}
