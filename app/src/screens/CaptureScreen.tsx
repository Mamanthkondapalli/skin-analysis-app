import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GhostButton, PrimaryButton, Screen } from '../components';
import { color, radius, space, type } from '../theme';

export function CaptureScreen({
  onCaptured,
  onBack,
}: {
  onCaptured: (base64: string) => void;
  onBack: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);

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
        <GhostButton label="Back" onPress={onBack} />
      </Screen>
    );
  }

  const capture = async () => {
    if (busy || !camera.current) return;
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ base64: true, quality: 0.5 });
      if (photo?.base64) onCaptured(photo.base64);
    } finally {
      setBusy(false);
    }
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
        <GhostButton label="Back" onPress={onBack} />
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
