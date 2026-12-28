import { attemptCameraCapture, type CameraFailureCode } from './scanAttempt';

export type PreviewPhase = 'starting' | 'ready' | 'capturing' | 'closed';
export const CAMERA_START_TIMEOUT_MS = 12_000;

type Dependencies = {
  takePicture: Parameters<typeof attemptCameraCapture>[0];
  scheduleStartupTimeout: (callback: () => void) => () => void;
  onCaptured: (base64: string) => void;
  onFailed: (code: CameraFailureCode) => void;
  onBack: () => void;
};

/** Own the preview-to-capture boundary, independent of camera hardware.
 * The Expo view and deterministic tests use this exact controller.
 */
export function createCameraPreview({ takePicture, scheduleStartupTimeout, onCaptured, onFailed, onBack }: Dependencies) {
  let phase: PreviewPhase = 'starting';
  let active = true;
  let generation = 0;
  let stopTimeout: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const getSnapshot = () => phase;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const publish = (next: PreviewPhase) => {
    phase = next;
    for (const listener of listeners) listener();
  };
  const clearStartup = () => {
    const cancel = stopTimeout;
    stopTimeout = null;
    cancel?.();
  };
  const close = () => {
    if (!active || phase === 'closed') return false;
    clearStartup();
    publish('closed');
    return true;
  };
  const onMountError = () => {
    if (close()) onFailed('camera_unavailable');
  };
  const start = () => {
    if (!active) {
      active = true;
      generation++;
      publish('starting');
    }
    if (phase !== 'starting' || stopTimeout) return;
    const expected = generation;
    try {
      const cancel = scheduleStartupTimeout(() => {
        if (active && generation === expected && phase === 'starting') onMountError();
      });
      if (active && generation === expected && phase === 'starting') stopTimeout = cancel;
      else cancel();
    } catch {
      onMountError();
    }
  };
  const onCameraReady = () => {
    if (!active || phase !== 'starting') return;
    clearStartup();
    publish('ready');
  };
  const capture = async () => {
    if (!active || phase !== 'ready') return;
    const expected = generation;
    publish('capturing');
    if (!active || generation !== expected || getSnapshot() !== 'capturing') return;
    const result = await attemptCameraCapture(takePicture);
    // Back, failed preview, unmount, or a new lifecycle can win while the
    // camera promise is pending. Its bytes must never reopen the scan.
    if (!active || generation !== expected || getSnapshot() !== 'capturing' || !close()) return;
    if (result.name === 'captured') onCaptured(result.base64);
    else onFailed(result.code);
  };
  const back = () => { if (close()) onBack(); };
  const dispose = () => {
    active = false;
    generation++;
    clearStartup();
    // No notification during unmount.
    phase = 'closed';
  };
  return { getSnapshot, subscribe, start, onCameraReady, onMountError, capture, back, dispose };
}
