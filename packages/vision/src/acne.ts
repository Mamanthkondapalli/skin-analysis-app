import { rgbToLab } from './color';
import { RegionMask } from './geometry';
import { median, toScore } from './stats';
import { ConcernScore, RawImage } from './types';

/**
 * Classical lesion-candidate detector, v0.
 *
 * Inflamed lesions are localized regions where a* (redness) sits well above
 * the facial baseline. We threshold the a* map, take connected components,
 * and filter by area and circularity so diffuse redness (rosacea-pattern,
 * measured separately) and linear artifacts are excluded.
 *
 * This is the documented placeholder for the learned detector. Free datasets
 * recorded for the upgrade path (see README §datasets): ACNE04 is
 * research-only — usable for this portfolio build, forecloses commercial use.
 */

export interface Lesion {
  x: number;
  y: number;
  areaPx: number;
  circularity: number;
}

export interface AcneResult extends Pick<ConcernScore, 'raw' | 'score'> {
  lesions: Lesion[];
}

export function detectAcne(
  image: RawImage,
  face: RegionMask,
  imageWidth: number,
): AcneResult {
  const w = imageWidth;
  const inMask = new Set<number>();
  const aVals = new Float32Array(face.indices.length);
  for (let k = 0; k < face.indices.length; k++) {
    const idx = face.indices[k];
    inMask.add(idx);
    const i = idx * 4;
    aVals[k] = rgbToLab(image.data[i], image.data[i + 1], image.data[i + 2]).a;
  }
  const baseline = median(Array.from(aVals));
  const threshold = baseline + 8;

  const hot = new Set<number>();
  for (let k = 0; k < face.indices.length; k++) {
    if (aVals[k] > threshold) hot.add(face.indices[k]);
  }

  // Connected components over the hot set (4-connectivity, BFS).
  const visited = new Set<number>();
  const lesions: Lesion[] = [];
  const faceArea = face.indices.length;
  hot.forEach((seed) => {
    if (visited.has(seed)) return;
    const queue = [seed];
    visited.add(seed);
    const pixels: number[] = [];
    let perimeter = 0;
    while (queue.length) {
      const idx = queue.pop() as number;
      pixels.push(idx);
      const neighbors = [idx - 1, idx + 1, idx - w, idx + w];
      let openEdges = 0;
      for (const n of neighbors) {
        if (!hot.has(n)) {
          openEdges++;
          continue;
        }
        if (!visited.has(n)) {
          visited.add(n);
          queue.push(n);
        }
      }
      if (openEdges > 0) perimeter++;
    }
    const area = pixels.length;
    // Reject specks (noise) and sprawling areas (diffuse redness, not lesions)
    if (area < 6 || area > faceArea * 0.02) return;
    const circularity = perimeter > 0 ? Math.min(1, (4 * Math.PI * area) / (perimeter * perimeter)) : 0;
    if (circularity < 0.15) return;
    let cx = 0;
    let cy = 0;
    for (const p of pixels) {
      cx += p % w;
      cy += Math.floor(p / w);
    }
    lesions.push({
      x: Math.round(cx / area),
      y: Math.round(cy / area),
      areaPx: area,
      circularity: Math.round(circularity * 100) / 100,
    });
  });

  const coveredFrac = lesions.reduce((s, l) => s + l.areaPx, 0) / Math.max(1, faceArea);
  const raw = lesions.length + coveredFrac * 400;
  return { raw, score: toScore(raw, 6, 3), lesions };
}
