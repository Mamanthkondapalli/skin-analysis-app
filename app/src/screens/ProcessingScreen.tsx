import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GhostButton, PrimaryButton, Screen } from '../components';
import { ScanErrorCode } from '../scanAttempt';
import { color, space, type } from '../theme';

/** The CV session is synchronous; don't present invented per-step progress. */
export function ProcessingScreen() {
  return (
    <Screen>
      <Text style={styles.title} accessibilityRole="header">Checking capture</Text>
      <Text style={styles.body}>
        Capture quality is checked first. Only a usable capture proceeds to measurement and routine generation.
      </Text>
    </Screen>
  );
}

const recoveryMessage: Record<ScanErrorCode, string> = {
  camera_unavailable: 'The camera preview could not start. Check camera access and try again.',
  capture_failed: 'The camera did not return a usable photo.',
  camera_interrupted: 'The camera scan was interrupted because the app was not active. Return to the app and choose Try again for a fresh scan.',
  capture_timeout: 'The camera took too long to return a photo. Try again when the previous capture finishes, or return to start. If it never responds, close and reopen the app or reload the web page.',
  invalid_capture: 'The captured image could not be read.',
  scan_failed: 'The scan did not finish successfully.',
};

export function ScanErrorScreen({
  code, onRetry, onBack,
}: { code: ScanErrorCode; onRetry: () => void; onBack: () => void }) {
  return (
    <Screen>
      <Text style={styles.title} accessibilityRole="header">Scan couldn't finish</Text>
      <Text style={styles.body}>{recoveryMessage[code]}</Text>
      <Text style={styles.body}>No scores or recommendations are available for this attempt.</Text>
      <View style={{ flex: 1 }} />
      <PrimaryButton label="Try again" onPress={onRetry} />
      <View style={{ height: space.m }} />
      <GhostButton label="Back to start" onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, color: color.textPrimary, marginBottom: space.m },
  body: { ...type.body, color: color.textSecondary, marginBottom: space.m },
});
