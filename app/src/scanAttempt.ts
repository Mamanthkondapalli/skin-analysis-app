/** Product boundary for acquisition and processing failures.
 * Neither error result contains a photo, exception, score, or recommendation.
 */
import { CaptureContext, RawImage } from '@skin/vision';
import { Catalog } from '@skin/knowledge';
import { decodeJpegBase64 } from './decode';
import { createSampleScan, runScanSession, ScanSession } from './scanSession';

export type CameraFailureCode = 'camera_unavailable' | 'capture_failed' | 'capture_timeout';
export type ScanErrorCode = CameraFailureCode | 'camera_interrupted' | 'invalid_capture' | 'scan_failed';
export type ScanError = { name: 'error'; code: ScanErrorCode };
export type ScanSource = { kind: 'camera'; base64: string } | { kind: 'sample' };

type CameraResult =
  | { name: 'captured'; base64: string }
  | { name: 'error'; code: 'capture_failed' };

export async function attemptCameraCapture(
  takePicture: () => Promise<{ base64?: string | null } | null | undefined>,
): Promise<CameraResult> {
  try {
    const photo = await takePicture();
    if (typeof photo?.base64 !== 'string' || !photo.base64.trim()) {
      return { name: 'error', code: 'capture_failed' };
    }
    return { name: 'captured', base64: photo.base64 };
  } catch {
    return { name: 'error', code: 'capture_failed' };
  }
}

export function runScanAttempt(
  source: ScanSource,
  ctx: CaptureContext,
  timestamp: string,
  catalog: Catalog,
): ScanSession | ScanError {
  let image: RawImage;
  try {
    if (source.kind === 'camera' && !source.base64.trim()) {
      return { name: 'error', code: 'invalid_capture' };
    }
    image = source.kind === 'camera'
      ? decodeJpegBase64(source.base64, 512)
      : createSampleScan();
  } catch {
    return { name: 'error', code: source.kind === 'camera' ? 'invalid_capture' : 'scan_failed' };
  }

  try {
    return runScanSession(image, ctx, timestamp, catalog);
  } catch {
    return { name: 'error', code: 'scan_failed' };
  }
}
