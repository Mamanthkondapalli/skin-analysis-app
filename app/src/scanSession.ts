/**
 * Pure product scan contract, shared by the Expo app and offline smoke runner.
 * No camera, React runtime, network or wall-clock dependency.
 */
import {
  AttributeVector,
  CaptureContext,
  measureGated,
  QualityReport,
  RawImage,
  syntheticFace,
  templateLandmarks,
} from '@skin/vision';
import { Catalog, recommend, Recommendation } from '@skin/knowledge';

export type ScanSession =
  | { name: 'retake'; quality: QualityReport }
  | { name: 'results'; attributes: AttributeVector; recommendation: Recommendation };

export function createSampleScan(): RawImage {
  return syntheticFace({
    shine: 0.35,
    redness: 0.5,
    darkPatches: 4,
    texture: 0.4,
    lesions: 3,
    seed: 7,
  });
}

export function runScanSession(
  image: RawImage,
  ctx: CaptureContext,
  timestamp: string,
  catalog: Catalog,
): ScanSession {
  const lm = templateLandmarks(image.width, image.height);
  const result = measureGated(image, lm, ctx, timestamp);
  if (result.kind === 'retake') return { name: 'retake', quality: result.quality };

  return {
    name: 'results',
    attributes: result.attributes,
    recommendation: recommend(result.attributes, catalog),
  };
}
