import { attemptCameraCapture, type CameraFailureCode } from './scanAttempt';

export type PreviewPhase = 'starting' | 'ready' | 'capturing' | 'closed';
export const CAMERA_START_TIMEOUT_MS = 12_000;
export const CAMERA_CAPTURE_TIMEOUT_MS = 10_000;

type TakePicture = Parameters<typeof attemptCameraCapture>[0];

/**
 * Keep at most one unresolved SDK capture across preview lifetimes. Closing
 * a preview (including a timeout) does not cancel takePictureAsync. Do not
 * allow another provider call until that promise settles.
 */
export function createCaptureGate() {
  let busy = false;
  const listeners = new Set<() => void>();
  const getSnapshot = () => busy;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const publish = (next: boolean) => {
    busy = next;
    for (const listener of listeners) listener();
  };
  const capture = (takePicture: TakePicture) => {
    if (busy) return null;
    publish(true);
    return attemptCameraCapture(takePicture).finally(() => publish(false));
  };
  return { getSnapshot, subscribe, capture };
}

type Dependencies = {
  takePicture: TakePicture;
  captureGate: ReturnType<typeof createCaptureGate>;
  scheduleStartupTimeout: (callback: () => void) => () => void;
  scheduleCaptureTimeout: (callback: () => void) => () => void;
  onCaptured: (base64: string) => void;
  onFailed: (code: CameraFailureCode) => void;
  onBack: () => void;
};

type CaptureAttempt = { cancel: (() => void) | null; resolve: () => void };

/** Own the preview-to-capture boundary, independent of camera hardware.
 * The Expo view and deterministic tests use this exact controller.
 */
export function createCameraPreview({
  takePicture, captureGate, scheduleStartupTimeout, scheduleCaptureTimeout,
  onCaptured, onFailed, onBack,
}: Dependencies) {
  let phase: PreviewPhase = 'starting';
  let active = true;
  let generation = 0;
  let stopTimeout: (() => void) | null = null;
  let pending: CaptureAttempt | null = null;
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
  const clearCapture = () => {
    const attempt = pending;
    pending = null;
    if (attempt) {
      attempt.cancel?.();
      attempt.resolve();
    }
  };
  const close = () => {
    if (!active || phase === 'closed') return false;
    clearStartup();
    clearCapture();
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
  const capture = (): Promise<void> => {
    if (!active || phase !== 'ready' || captureGate.getSnapshot()) return Promise.resolve();
    return new Promise(resolve => {
      const expected = generation;
      const attempt: CaptureAttempt = { cancel: null, resolve };
      pending = attempt;
      const isCurrent = () => active && generation === expected &&
        phase === 'capturing' && pending === attempt;
      publish('capturing');
      if (!isCurrent()) return;
      const timeout = () => {
        if (isCurrent() && close()) onFailed('capture_timeout');
      };
      try {
        const cancel = scheduleCaptureTimeout(timeout);
        if (isCurrent()) attempt.cancel = cancel;
        else { cancel(); return; }
      } catch {
        if (isCurrent() && close()) onFailed('capture_failed');
        return;
      }

      // Gate subscribers may synchronously abandon this preview during
      // reservation. Recheck before actually invoking the SDK.
      const operation = captureGate.capture(() => isCurrent()
        ? takePicture() : Promise.resolve(undefined));
      if (!operation) {
        // A competing lifecycle acquired the shared gate. Keep this ready
        // preview usable when the prior provider call finally settles.
        if (isCurrent()) { clearCapture(); publish('ready'); }
        return;
      }
      void operation.then(result => {
        // The SDK may resolve/reject after the deadline, Back, mount failure,
        // disposal or a new lifecycle. It releases only the shared gate,
        // never reopening an abandoned scan or handing off its bytes.
        if (!isCurrent() || !close()) return;
        if (result.name === 'captured') onCaptured(result.base64);
        else onFailed(result.code);
      });
    });
  };
  const back = () => { if (close()) onBack(); };
  const dispose = () => {
    active = false;
    generation++;
    clearStartup();
    clearCapture();
    // No notification during unmount.
    phase = 'closed';
  };
  return { getSnapshot, subscribe, start, onCameraReady, onMountError, capture, back, dispose };
}
