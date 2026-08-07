import { FaceLandmarks, RawImage } from './types';

/**
 * Sclera-based white normalisation. Samples small patches just inside the
 * inner eye corners, takes the brightest quartile as the sclera estimate, and
 * returns per-channel gains that map it to neutral white (235,235,235).
 * Gains are clamped to [0.6, 1.8] so a failed sclera sample cannot wreck the
 * image; callers can inspect `confident` to lower downstream confidence.
 */
export interface WhiteBalance {
  gainR: number;
  gainG: number;
  gainB: number;
  confident: boolean;
}

const TARGET = 235;

export function estimateWhiteBalance(
  image: RawImage,
  lm: FaceLandmarks,
): WhiteBalance {
  const eyeSpan = Math.hypot(
    lm.rightEyeInner.x - lm.leftEyeInner.x,
    lm.rightEyeInner.y - lm.leftEyeInner.y,
  );
  const r = Math.max(2, Math.round(eyeSpan * 0.06));
  const centers = [lm.leftEyeInner, lm.rightEyeInner];
  const samples: Array<[number, number, number]> = [];
  for (const c of centers) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = Math.round(c.x + dx);
        const y = Math.round(c.y + dy);
        if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
        const i = (y * image.width + x) * 4;
        samples.push([image.data[i], image.data[i + 1], image.data[i + 2]]);
      }
    }
  }
  if (samples.length < 8) {
    return { gainR: 1, gainG: 1, gainB: 1, confident: false };
  }
  samples.sort((a, b) => b[0] + b[1] + b[2] - (a[0] + a[1] + a[2]));
  const top = samples.slice(0, Math.max(2, Math.floor(samples.length / 4)));
  let mr = 0;
  let mg = 0;
  let mb = 0;
  for (const [sr, sg, sb] of top) {
    mr += sr;
    mg += sg;
    mb += sb;
  }
  mr /= top.length;
  mg /= top.length;
  mb /= top.length;
  const bright = (mr + mg + mb) / 3 > 120;
  const clamp = (g: number) => Math.min(1.8, Math.max(0.6, g));
  return {
    gainR: clamp(TARGET / Math.max(1, mr)),
    gainG: clamp(TARGET / Math.max(1, mg)),
    gainB: clamp(TARGET / Math.max(1, mb)),
    confident: bright,
  };
}

/** Returns a new image with gains applied (input untouched). */
export function applyWhiteBalance(image: RawImage, wb: WhiteBalance): RawImage {
  const out = new Uint8ClampedArray(image.data.length);
  for (let i = 0; i < image.data.length; i += 4) {
    out[i] = Math.min(255, image.data[i] * wb.gainR);
    out[i + 1] = Math.min(255, image.data[i + 1] * wb.gainG);
    out[i + 2] = Math.min(255, image.data[i + 2] * wb.gainB);
    out[i + 3] = image.data[i + 3];
  }
  return { width: image.width, height: image.height, data: out };
}
