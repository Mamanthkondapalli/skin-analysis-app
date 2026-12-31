import type { Recommendation } from '@skin/knowledge';
import type { CameraFailureCode, ScanError, ScanSource } from './scanAttempt';
import type { ScanSession } from './scanSession';

type ReturnRoute = 'capture' | 'consent';

type StageData =
  | { name: 'consent' }
  | { name: 'capture' }
  | { name: 'processing'; retry: ReturnRoute }
  | (ScanError & { retry: ReturnRoute })
  | (ScanSession & { source: ScanSource['kind'] })
  | { name: 'routine'; recommendation: Recommendation; source: ScanSource['kind'] };

export type Stage = StageData & { readonly revision: number };

export type FlowAction =
  | { type: 'agree' }
  | { type: 'demo' }
  | { type: 'captured'; base64: string }
  | { type: 'capture_failed'; code?: CameraFailureCode }
  | { type: 'back' }
  | { type: 'retry' }
  | { type: 'next' };

type Dependencies = {
  // The app supplies its initial AppState; true preserves camera-free test callers.
  cameraInitiallyActive?: boolean;
  run: (source: ScanSource) => ScanSession | ScanError;
  // Schedule the next turn; return a cancellation function. The callback may
  // still arrive after cancellation, so identity checks are required regardless.
  schedule: (callback: () => void) => () => void;
};

type Pending = {
  token: object;
  stage: Stage;
  source: ScanSource | null;
  retry: ReturnRoute;
  cancel: (() => void) | null;
};

/**
 * Owns the product navigation/attempt lifecycle, shared by Expo and the
 * deterministic smoke runner. Screen events carry the exact rendered snapshot,
 * not merely a route name. Raw capture bytes are never part of a snapshot.
 */
export function createScanFlow({ run, schedule, cameraInitiallyActive = true }: Dependencies) {
  let revision = 0;
  let current: Stage = { name: 'consent', revision };
  let active = true;
  let cameraActive = cameraInitiallyActive;
  let pending: Pending | null = null;
  const listeners = new Set<() => void>();

  const getSnapshot = () => current;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const publish = (data: StageData) => {
    current = { ...data, revision: ++revision };
    for (const listener of listeners) listener();
  };

  const discardPending = () => {
    const abandoned = pending;
    pending = null;
    if (abandoned) {
      abandoned.source = null;
      const cancel = abandoned.cancel;
      abandoned.cancel = null;
      cancel?.();
    }
  };

  const interrupted = () => {
    discardPending();
    publish({ name: 'error', code: 'camera_interrupted', retry: 'capture' });
  };

  // Invalidate the exact camera stage immediately when the app is no longer
  // active, before React unmounts the preview. A queued callback must not
  // analyze an old capture when the user returns to the app.
  const setCameraActive = (next: boolean) => {
    cameraActive = next;
    if (active && !next && (current.name === 'capture' ||
        (current.name === 'processing' && current.retry === 'capture'))) {
      interrupted();
    }
  };
  const canUseCamera = (expected: Stage) =>
    active && cameraActive && current === expected && expected.name === 'capture';
  const enterCapture = () => {
    if (cameraActive) publish({ name: 'capture' });
    else if (current.name !== 'error' || current.code !== 'camera_interrupted') interrupted();
  };

  // A disposed flow rejects old events even if an effect is reactivated (React
  // StrictMode). Reset without notifying listeners during unmount.
  const dispose = () => {
    active = false;
    discardPending();
    current = { name: 'consent', revision: ++revision };
  };

  const activate = () => {
    if (!active) {
      active = true;
      publish({ name: 'consent' });
    }
  };

  const finish = (token: object) => {
    const attempt = pending;
    if (!active || !attempt || attempt.token !== token ||
        current !== attempt.stage || attempt.source === null) return;
    const source = attempt.source;
    attempt.source = null;
    attempt.cancel = null;
    pending = null;

    let result: ScanSession | ScanError;
    try {
      result = run(source);
    } catch {
      result = { name: 'error', code: 'scan_failed' };
    }
    // Even a reentrant injected runner cannot overwrite a newer navigation.
    if (!active || current !== attempt.stage) return;
    publish(result.name === 'error'
      ? { ...result, retry: attempt.retry }
      : { ...result, source: source.kind });
  };

  const callbackFor = (token: object) => () => finish(token);

  const start = (source: ScanSource) => {
    const retry = source.kind === 'camera' ? 'capture' : 'consent';
    const stage: Stage = { name: 'processing', retry, revision: ++revision };
    const token = {};
    const attempt: Pending = { token, stage, source, retry, cancel: null };
    pending = attempt;
    current = stage;
    for (const listener of listeners) listener();
    if (pending !== attempt || !active || current !== stage) return;

    try {
      // Closure retains only a token, not the raw image.
      const cancel = schedule(callbackFor(token));
      if (pending === attempt) attempt.cancel = cancel;
      else cancel();
    } catch {
      if (pending !== attempt || current !== stage || !active) return;
      discardPending();
      publish({ name: 'error', code: 'scan_failed', retry });
    }
  };

  const dispatch = (expected: Stage, action: FlowAction): boolean => {
    if (!active || current !== expected) return false;
    if (action.type === 'back' && current.name !== 'consent') {
      const route = current.name === 'processing' ? current.retry : 'consent';
      discardPending();
      if (route === 'capture') enterCapture();
      else publish({ name: route });
      return true;
    }

    switch (current.name) {
      case 'consent':
        if (action.type === 'agree') { enterCapture(); return true; }
        if (action.type === 'demo') { start({ kind: 'sample' }); return true; }
        break;
      case 'capture':
        if (!canUseCamera(expected)) return false;
        if (action.type === 'captured') { start({ kind: 'camera', base64: action.base64 }); return true; }
        if (action.type === 'capture_failed') {
          publish({ name: 'error', code: action.code ?? 'capture_failed', retry: 'capture' });
          return true;
        }
        break;
      case 'error':
        if (action.type === 'retry') {
          if (current.retry === 'capture') enterCapture();
          else publish({ name: 'consent' });
          return true;
        }
        break;
      case 'retake':
        if (action.type === 'retry') {
          if (current.source === 'sample') publish({ name: 'consent' });
          else enterCapture();
          return true;
        }
        break;
      case 'results':
        if (action.type === 'next') {
          publish({ name: 'routine', recommendation: current.recommendation, source: current.source });
          return true;
        }
        break;
    }
    return false;
  };

  return { getSnapshot, subscribe, dispatch, activate, dispose, setCameraActive, canUseCamera };
}
