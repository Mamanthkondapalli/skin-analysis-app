import { luma, rgbToLab, saturation } from './color';
import { RegionMask } from './geometry';
import { mean, median, stdDev, toScore } from './stats';
import { ConcernScore, RawImage } from './types';

/**
 * Each measure returns { raw, score } — confidence is attached by the
 * pipeline, which knows capture quality and pixel support.
 *
 * Logistic mid/spread constants are initial estimates; the calibration study
 * (scripts/calibration-report.mjs) is the mechanism for refining them and for
 * establishing the per-concern noise floor σ.
 */

type Measure = Pick<ConcernScore, 'raw' | 'score'>;

function labOfRegion(image: RawImage, mask: RegionMask) {
  const L = new Float32Array(mask.indices.length);
  const a = new Float32Array(mask.indices.length);
  const b = new Float32Array(mask.indices.length);
  for (let k = 0; k < mask.indices.length; k++) {
    const i = mask.indices[k] * 4;
    const lab = rgbToLab(image.data[i], image.data[i + 1], image.data[i + 2]);
    L[k] = lab.L;
    a[k] = lab.a;
    b[k] = lab.b;
  }
  return { L, a, b };
}

/**
 * Oiliness: fraction of region pixels that are specular — bright relative to
 * the region median AND desaturated (shine reflects the light source colour,
 * not skin colour).
 */
export function measureOiliness(image: RawImage, masks: RegionMask[]): Measure {
  let specular = 0;
  let total = 0;
  for (const mask of masks) {
    const lumas = new Float32Array(mask.indices.length);
    for (let k = 0; k < mask.indices.length; k++) {
      const i = mask.indices[k] * 4;
      lumas[k] = luma(image.data[i], image.data[i + 1], image.data[i + 2]);
    }
    const med = median(Array.from(lumas));
    for (let k = 0; k < mask.indices.length; k++) {
      const i = mask.indices[k] * 4;
      const sat = saturation(image.data[i], image.data[i + 1], image.data[i + 2]);
      if (lumas[k] > med * 1.25 && lumas[k] > 160 && sat < 0.25) specular++;
      total++;
    }
  }
  const raw = total ? specular / total : 0;
  return { raw, score: toScore(raw, 0.06, 0.03) };
}

/** Redness: mean a* in target regions minus mean a* of the surround. */
export function measureRedness(
  image: RawImage,
  targets: RegionMask[],
  surround: RegionMask,
): Measure {
  const targetA: number[] = [];
  for (const mask of targets) {
    const { a } = labOfRegion(image, mask);
    for (let k = 0; k < a.length; k++) targetA.push(a[k]);
  }
  const { a: surA } = labOfRegion(image, surround);
  const raw = mean(targetA) - mean(surA);
  return { raw, score: toScore(raw, 4, 2.5) };
}

/**
 * Hyperpigmentation: mean absolute deviation of patch-median L* from the
 * region median, over a grid of patches. Uneven tone = patches disagree.
 */
export function measureHyperpigmentation(
  image: RawImage,
  mask: RegionMask,
  imageWidth: number,
): Measure {
  const patch = 8;
  const byPatch = new Map<number, number[]>();
  for (let k = 0; k < mask.indices.length; k++) {
    const idx = mask.indices[k];
    const x = idx % imageWidth;
    const y = Math.floor(idx / imageWidth);
    const key = Math.floor(y / patch) * 4096 + Math.floor(x / patch);
    const i = idx * 4;
    const { L } = rgbToLab(image.data[i], image.data[i + 1], image.data[i + 2]);
    const arr = byPatch.get(key);
    if (arr) arr.push(L);
    else byPatch.set(key, [L]);
  }
  const patchMedians: number[] = [];
  byPatch.forEach((Ls) => {
    if (Ls.length >= patch) patchMedians.push(median(Ls));
  });
  if (patchMedians.length < 4) return { raw: 0, score: 0 };
  const regionMed = median(patchMedians);
  const raw = mean(patchMedians.map((m) => Math.abs(m - regionMed)));
  return { raw, score: toScore(raw, 3.5, 1.5) };
}

/**
 * Pores: high-frequency texture energy — mean absolute response of a 3×3
 * high-pass on luma. Sampled on the pixel grid inside the mask.
 */
export function measurePores(
  image: RawImage,
  masks: RegionMask[],
  imageWidth: number,
): Measure {
  let energy = 0;
  let n = 0;
  const w = imageWidth;
  const lumaAt = (idx: number) => {
    const i = idx * 4;
    return luma(image.data[i], image.data[i + 1], image.data[i + 2]);
  };
  for (const mask of masks) {
    for (let k = 0; k < mask.indices.length; k++) {
      const idx = mask.indices[k];
      const x = idx % w;
      const y = Math.floor(idx / w);
      if (x < 1 || y < 1 || x >= image.width - 1 || y >= image.height - 1) continue;
      const hp =
        8 * lumaAt(idx) -
        lumaAt(idx - 1) -
        lumaAt(idx + 1) -
        lumaAt(idx - w) -
        lumaAt(idx + w) -
        lumaAt(idx - w - 1) -
        lumaAt(idx - w + 1) -
        lumaAt(idx + w - 1) -
        lumaAt(idx + w + 1);
      energy += Math.abs(hp) / 8;
      n++;
    }
  }
  const raw = n ? energy / n : 0;
  return { raw, score: toScore(raw, 4, 2) };
}

/**
 * Fine lines: density of oriented edges (Sobel magnitude above threshold with
 * a dominant orientation), which distinguishes linear structure from noise.
 */
export function measureFineLines(
  image: RawImage,
  masks: RegionMask[],
  imageWidth: number,
): Measure {
  const w = imageWidth;
  const lumaAt = (idx: number) => {
    const i = idx * 4;
    return luma(image.data[i], image.data[i + 1], image.data[i + 2]);
  };
  let edgePixels = 0;
  let total = 0;
  const orientationBins = new Float32Array(8);
  for (const mask of masks) {
    for (let k = 0; k < mask.indices.length; k++) {
      const idx = mask.indices[k];
      const x = idx % w;
      const y = Math.floor(idx / w);
      if (x < 1 || y < 1 || x >= image.width - 1 || y >= image.height - 1) continue;
      const gx =
        lumaAt(idx - w + 1) + 2 * lumaAt(idx + 1) + lumaAt(idx + w + 1) -
        lumaAt(idx - w - 1) - 2 * lumaAt(idx - 1) - lumaAt(idx + w - 1);
      const gy =
        lumaAt(idx + w - 1) + 2 * lumaAt(idx + w) + lumaAt(idx + w + 1) -
        lumaAt(idx - w - 1) - 2 * lumaAt(idx - w) - lumaAt(idx - w + 1);
      const mag = Math.hypot(gx, gy);
      total++;
      if (mag > 60) {
        edgePixels++;
        const ang = Math.atan2(gy, gx);
        const bin = Math.floor(((ang + Math.PI) / (2 * Math.PI)) * 8) % 8;
        orientationBins[bin] += 1;
      }
    }
  }
  if (total === 0) return { raw: 0, score: 0 };
  const density = edgePixels / total;
  const binSum = orientationBins.reduce((a, b) => a + b, 0);
  const coherence = binSum > 0 ? Math.max(...orientationBins) / binSum : 0;
  const raw = density * (0.5 + coherence);
  return { raw, score: toScore(raw, 0.05, 0.025) };
}

/**
 * Dryness: mid-scale roughness (std of luma after high-pass suppression of
 * fine noise) plus bright flake candidates (small very-bright low-sat specks).
 */
export function measureDryness(
  image: RawImage,
  masks: RegionMask[],
  imageWidth: number,
): Measure {
  const w = imageWidth;
  let flakes = 0;
  let total = 0;
  const locals: number[] = [];
  const lumaAt = (idx: number) => {
    const i = idx * 4;
    return luma(image.data[i], image.data[i + 1], image.data[i + 2]);
  };
  for (const mask of masks) {
    const vals: number[] = [];
    for (let k = 0; k < mask.indices.length; k++) {
      const idx = mask.indices[k];
      const x = idx % w;
      const y = Math.floor(idx / w);
      if (x < 2 || y < 2 || x >= image.width - 2 || y >= image.height - 2) continue;
      const center = lumaAt(idx);
      const around =
        (lumaAt(idx - 2) + lumaAt(idx + 2) + lumaAt(idx - 2 * w) + lumaAt(idx + 2 * w)) / 4;
      vals.push(center - around);
      total++;
      const i = idx * 4;
      const sat = saturation(image.data[i], image.data[i + 1], image.data[i + 2]);
      if (center - around > 22 && sat < 0.2) flakes++;
    }
    if (vals.length > 1) locals.push(stdDev(vals));
  }
  const roughness = mean(locals);
  const flakeFrac = total ? flakes / total : 0;
  const raw = roughness + flakeFrac * 200;
  return { raw, score: toScore(raw, 7, 3) };
}
