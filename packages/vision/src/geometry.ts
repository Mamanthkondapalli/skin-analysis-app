import { FaceLandmarks, Point, RawImage, Region } from './types';

/** Pixel indices (into width*height space) belonging to a region polygon. */
export interface RegionMask {
  region: Region;
  indices: Int32Array;
}

function pointInPolygon(px: number, py: number, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function rasterizePolygon(
  poly: Point[],
  width: number,
  height: number,
): Int32Array {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  minX = Math.max(0, Math.floor(minX));
  minY = Math.max(0, Math.floor(minY));
  maxX = Math.min(width - 1, Math.ceil(maxX));
  maxY = Math.min(height - 1, Math.ceil(maxY));
  const out: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (pointInPolygon(x + 0.5, y + 0.5, poly)) out.push(y * width + x);
    }
  }
  return Int32Array.from(out);
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Region polygons derived from landmark anchors. Proportions follow standard
 * facial-thirds geometry; exact shapes matter less than being *consistent*
 * between scans, which the matched-condition gate enforces.
 */
export function regionPolygons(lm: FaceLandmarks): Record<Region, Point[]> {
  const eyeMidL = lerp(lm.leftEyeOuter, lm.leftEyeInner, 0.5);
  const eyeMidR = lerp(lm.rightEyeOuter, lm.rightEyeInner, 0.5);
  const eyeLineY = (eyeMidL.y + eyeMidR.y) / 2;
  const faceW = lm.faceRight.x - lm.faceLeft.x;
  const browY = eyeLineY - 0.06 * faceW;

  const forehead: Point[] = [
    { x: lm.faceLeft.x + 0.18 * faceW, y: lm.foreheadCenter.y - 0.10 * faceW },
    { x: lm.faceRight.x - 0.18 * faceW, y: lm.foreheadCenter.y - 0.10 * faceW },
    { x: lm.faceRight.x - 0.14 * faceW, y: browY },
    { x: lm.faceLeft.x + 0.14 * faceW, y: browY },
  ];

  const nose: Point[] = [
    { x: lm.noseBridge.x - 0.07 * faceW, y: lm.noseBridge.y },
    { x: lm.noseBridge.x + 0.07 * faceW, y: lm.noseBridge.y },
    { x: lm.noseTip.x + 0.10 * faceW, y: lm.noseTip.y + 0.04 * faceW },
    { x: lm.noseTip.x - 0.10 * faceW, y: lm.noseTip.y + 0.04 * faceW },
  ];

  const tzone: Point[] = [
    forehead[0],
    forehead[1],
    forehead[2],
    { x: lm.noseBridge.x + 0.08 * faceW, y: lm.noseBridge.y },
    { x: lm.noseTip.x + 0.10 * faceW, y: lm.noseTip.y + 0.04 * faceW },
    { x: lm.noseTip.x - 0.10 * faceW, y: lm.noseTip.y + 0.04 * faceW },
    { x: lm.noseBridge.x - 0.08 * faceW, y: lm.noseBridge.y },
    forehead[3],
  ];

  const leftCheek: Point[] = [
    { x: lm.faceLeft.x + 0.06 * faceW, y: eyeLineY + 0.10 * faceW },
    { x: lm.noseTip.x - 0.14 * faceW, y: eyeLineY + 0.12 * faceW },
    { x: lm.mouthLeft.x - 0.04 * faceW, y: lm.mouthLeft.y },
    { x: lm.faceLeft.x + 0.10 * faceW, y: lm.mouthLeft.y },
  ];

  const rightCheek: Point[] = [
    { x: lm.noseTip.x + 0.14 * faceW, y: eyeLineY + 0.12 * faceW },
    { x: lm.faceRight.x - 0.06 * faceW, y: eyeLineY + 0.10 * faceW },
    { x: lm.faceRight.x - 0.10 * faceW, y: lm.mouthRight.y },
    { x: lm.mouthRight.x + 0.04 * faceW, y: lm.mouthRight.y },
  ];

  const perioral: Point[] = [
    { x: lm.mouthLeft.x - 0.05 * faceW, y: lm.mouthLeft.y - 0.06 * faceW },
    { x: lm.mouthRight.x + 0.05 * faceW, y: lm.mouthRight.y - 0.06 * faceW },
    { x: lm.mouthRight.x + 0.05 * faceW, y: lm.chin.y },
    { x: lm.mouthLeft.x - 0.05 * faceW, y: lm.chin.y },
  ];

  const periorbital: Point[] = [
    { x: lm.leftEyeOuter.x - 0.06 * faceW, y: eyeLineY - 0.05 * faceW },
    { x: lm.rightEyeOuter.x + 0.06 * faceW, y: eyeLineY - 0.05 * faceW },
    { x: lm.rightEyeOuter.x + 0.06 * faceW, y: eyeLineY + 0.09 * faceW },
    { x: lm.leftEyeOuter.x - 0.06 * faceW, y: eyeLineY + 0.09 * faceW },
  ];

  const fullFace: Point[] = [
    { x: lm.faceLeft.x, y: lm.foreheadCenter.y - 0.12 * faceW },
    { x: lm.faceRight.x, y: lm.foreheadCenter.y - 0.12 * faceW },
    { x: lm.faceRight.x, y: lm.chin.y },
    { x: lm.faceLeft.x, y: lm.chin.y },
  ];

  return {
    tzone,
    leftCheek,
    rightCheek,
    nose,
    forehead,
    perioral,
    periorbital,
    fullFace,
  };
}

export function regionMasks(
  lm: FaceLandmarks,
  image: RawImage,
): Record<Region, RegionMask> {
  const polys = regionPolygons(lm);
  const out = {} as Record<Region, RegionMask>;
  (Object.keys(polys) as Region[]).forEach((r) => {
    out[r] = {
      region: r,
      indices: rasterizePolygon(polys[r], image.width, image.height),
    };
  });
  return out;
}
