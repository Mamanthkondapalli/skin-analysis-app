import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GhostButton, PrimaryButton, Screen } from '../components';
import { color, radius, space, type } from '../theme';
import { attemptCameraCapture } from '../scanAttempt';

export function CaptureScreen({
  onCaptured,
  onCaptureFailed,
  onBack,
}: {
  onCaptured: (base64: string) => void;
  onCaptureFailed: () => void;
  onBack: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const capturing = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const goBack = () => {
    if (!active.current) return;
    active.current = false;
    onBack();
  };

  if (!permission?.granted) {
    return (
      <Screen>
        <Text style={styles.title}>Camera access</Text>
        <Text style={styles.body}>
          The scan needs the front camera. Nothing is uploaded — analysis runs
          on this device.
        </Text>
        <View style={{ flex: 1 }} />
        <PrimaryButton label="Allow camera" onPress={requestPermission} />
        <View style={{ height: space.m }} />
        <GhostButton label="Back" onPress={goBack} />
      </Screen>
    );
  }

  const capture = async () => {
    if (!active.current || capturing.current || !camera.current) return;
    const device = camera.current;
    capturing.current = true;
    setBusy(true);
    const result = await attemptCameraCapture(
      () => device.takePictureAsync({ base64: true, quality: 0.5 }),
    );
    // A camera promise may resolve after Back or unmount. Never reopen the
    // scan from a discarded capture, and avoid touching unmounted state.
    if (!active.current) return;
    active.current = false; // one capture handoff per mounted screen
    capturing.current = false;
    setBusy(false);
    if (result.name === 'captured') onCaptured(result.base64);
    else onCaptureFailed();
  };

  return (
    <Screen style={{ paddingHorizontal: 0, paddingTop: 0 }}>
      <View style={styles.cameraWrap}>
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front" />
        <View pointerEvents="none" style={styles.ovalOverlay} />
        <Text style={styles.hint}>
          Fill the oval, face the camera straight on, even light
        </Text>
      </View>
      <View style={styles.controls}>
        <PrimaryButton label={busy ? 'Capturing…' : 'Capture'} onPress={capture} disabled={busy} />
        <View style={{ height: space.m }} />
        <GhostButton label="Back" onPress={goBack} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, color: color.textPrimary, marginBottom: space.m },
  body: { ...type.body, color: color.textSecondary },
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
  controls: { padding: space.xl },
});
