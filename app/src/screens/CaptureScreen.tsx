import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { GhostButton, PrimaryButton, Screen, ScreenHeading } from '../components';
import { color, radius, space, type } from '../theme';
import { CAMERA_CAPTURE_TIMEOUT_MS, CAMERA_START_TIMEOUT_MS, createCaptureGate, createCameraPreview } from '../cameraPreview';
import type { CameraFailureCode } from '../scanAttempt';

type Props = {
  isCurrent: () => boolean;
  onCaptured: (base64: string) => void;
  onCaptureFailed: (code: CameraFailureCode) => void;
  onBack: () => void;
};

// One gate per app runtime, not per mounted preview. Retry cannot issue a
// second SDK capture (or mount another camera view) while one is unresolved.
const captureGate = createCaptureGate();

export function CaptureScreen(props: Props) {
  const busy = useSyncExternalStore(captureGate.subscribe, captureGate.getSnapshot, captureGate.getSnapshot);
  const [admitted, setAdmitted] = useState(!busy);
  useEffect(() => { if (!busy) setAdmitted(true); }, [busy]);
  // Query explicitly so an unsupported/failed permissions API is recoverable.
  const [permission, requestPermission, getPermission] = useCameraPermissions({ get: false });
  const [checkFailed, setCheckFailed] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [requestFailed, setRequestFailed] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    let current = true;
    if (props.isCurrent()) void getPermission().catch(() => {
      if (current && active.current && props.isCurrent()) setCheckFailed(true);
    });
    return () => { current = false; active.current = false; };
  }, [getPermission]);
  const goBack = () => {
    if (!active.current || !props.isCurrent()) return;
    active.current = false;
    props.onBack();
  };
  const request = async () => {
    if (!active.current || !props.isCurrent() || pending.current || (permission ? !permission.canAskAgain : !checkFailed)) return;
    pending.current = true;
    setRequesting(true);
    setRequestFailed(false);
    try {
      await requestPermission();
    } catch {
      if (active.current && props.isCurrent()) setRequestFailed(true);
    } finally {
      pending.current = false;
      if (active.current && props.isCurrent()) setRequesting(false);
    }
  };

  // A late permission result or gate notification can render before the
  // parent commits a newer route. Never mount a stale camera preview.
  if (!props.isCurrent()) return null;

  if (!admitted) {
    return (
      <Screen>
        <ScreenHeading style={styles.title}>Waiting for previous capture</ScreenHeading>
        <Text style={styles.body} accessibilityLiveRegion="polite">
          A previous camera request is still finishing. When it returns, the preview can open. If it never responds, close and reopen the app or reload the web page.
        </Text>
        <View style={{ flex: 1 }} />
        <GhostButton label="Back" onPress={goBack} />
      </Screen>
    );
  }

  if (!permission?.granted) {
    const blocked = permission !== null && !permission.canAskAgain;
    return (
      <Screen>
        <ScreenHeading style={styles.title}>Camera access</ScreenHeading>
        <Text style={styles.body}>
          The scan needs the front camera. Nothing is uploaded — analysis runs
          on this device.
        </Text>
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {requestFailed ? 'Camera access could not be requested. Try again.' : !permission
            ? checkFailed ? 'Camera access could not be checked. You can request it directly.' : 'Checking camera access…'
            : blocked
              ? 'Camera access is blocked. Enable it in your device or browser settings, then return to the scan.'
              : permission.status === 'denied'
                ? 'Camera access was denied. Try again or check your settings.'
                : 'Allow camera access to start the preview.'}
        </Text>
        <View style={{ flex: 1 }} />
        {!blocked && <PrimaryButton label={requesting ? 'Requesting access…' : 'Allow camera'} onPress={request}
          disabled={(!permission && !checkFailed) || requesting} restoreFocusOnEnable />}
        <View style={{ height: space.m }} />
        <GhostButton label="Back" onPress={goBack} />
      </Screen>
    );
  }

  // Permission and preview have separate lifetimes: the controller is
  // disposed whenever the preview itself disappears, not just on screen Back.
  return <CameraPreview {...props} onBack={goBack} />;
}

function CameraPreview({ isCurrent, onCaptured, onCaptureFailed, onBack }: Props) {
  const camera = useRef<CameraView>(null);
  const [preview] = useState(() => createCameraPreview({
    takePicture: () => isCurrent() ? camera.current?.takePictureAsync({
      base64: true, quality: 0.5,
      // Expo web defaults to PNG; the shared pipeline decodes JPEG only.
      // imageType is web-specific, leaving native capture options unchanged.
      ...(Platform.OS === 'web' ? { imageType: 'jpg' as const } : {}),
    }) ?? Promise.resolve(undefined) : Promise.resolve(undefined),
    captureGate,
    scheduleCaptureTimeout: (callback) => {
      const timer = setTimeout(callback, CAMERA_CAPTURE_TIMEOUT_MS);
      return () => clearTimeout(timer);
    },
    scheduleStartupTimeout: (callback) => {
      const timer = setTimeout(callback, CAMERA_START_TIMEOUT_MS);
      return () => clearTimeout(timer);
    },
    onCaptured,
    onFailed: onCaptureFailed,
    onBack,
  }));
  const phase = useSyncExternalStore(preview.subscribe, preview.getSnapshot, preview.getSnapshot);
  const busy = useSyncExternalStore(captureGate.subscribe, captureGate.getSnapshot, captureGate.getSnapshot);
  useEffect(() => {
    preview.start();
    return () => preview.dispose();
  }, [preview]);

  return (
    <Screen style={{ paddingHorizontal: 0, paddingTop: 0 }}>
      <View style={styles.cameraWrap}>
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front"
          onCameraReady={preview.onCameraReady} onMountError={preview.onMountError} />
        <View pointerEvents="none" style={styles.ovalOverlay} />
        <Text style={styles.hint}>
          Fill the oval, face the camera straight on, even light
        </Text>
      </View>
      <View style={styles.controls}>
        <ScreenHeading style={styles.previewTitle}>Camera preview</ScreenHeading>
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {phase === 'starting' ? 'Waiting for camera preview…' : phase === 'ready' ? busy ? 'Waiting for previous capture…' : 'Camera preview ready' : 'Finishing capture…'}
        </Text>
        <PrimaryButton label={phase === 'starting' ? 'Starting camera…' : phase === 'ready' ? 'Capture' : 'Capturing…'}
          onPress={() => { if (isCurrent()) void preview.capture(); }} disabled={phase !== 'ready' || busy} />
        <View style={{ height: space.m }} />
        <GhostButton label="Back" onPress={preview.back} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, color: color.textPrimary, marginBottom: space.m },
  body: { ...type.body, color: color.textSecondary },
  status: { ...type.caption, color: color.textSecondary, marginBottom: space.m },
  cameraWrap: { flex: 1, overflow: 'hidden' },
  ovalOverlay: {
    position: 'absolute',
    left: '19%',
    right: '19%',
    top: '12%',
    bottom: '24%',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: color.accent,
    opacity: 0.7,
  },
  hint: {
    ...type.caption,
    color: color.textPrimary,
    position: 'absolute',
    bottom: space.l,
    alignSelf: 'center',
    backgroundColor: color.surface,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    borderRadius: radius.control,
    overflow: 'hidden',
  },
  previewTitle: { ...type.heading, color: color.textPrimary, marginBottom: space.s },
  controls: { padding: space.xl },
});
