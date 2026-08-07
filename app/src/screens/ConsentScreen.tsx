import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GhostButton, PrimaryButton, Screen } from '../components';
import { color, space, type } from '../theme';

export function ConsentScreen({
  onAgree,
  onDemo,
}: {
  onAgree: () => void;
  onDemo: () => void;
}) {
  return (
    <Screen>
      <Text style={styles.display}>Skin analysis</Text>
      <Text style={styles.body}>
        This app measures how your skin looks — oiliness, redness, texture, tone
        evenness — and suggests a routine you can grow into safely.
      </Text>
      <View style={{ height: space.xl }} />
      <Text style={styles.heading}>Before you scan</Text>
      <Text style={styles.body}>
        Your face is analysed entirely on this device. The photo never leaves
        your phone — only a dozen numbers describing skin attributes are stored.
      </Text>
      <Text style={styles.body}>
        Scanning creates measurements derived from your face geometry. By
        continuing you consent to this processing on your device.
      </Text>
      <Text style={styles.caption}>
        This app describes how skin looks. It does not diagnose or treat any
        condition and is not a substitute for a dermatologist.
      </Text>
      <View style={{ flex: 1 }} />
      <PrimaryButton label="I agree — start scan" onPress={onAgree} />
      <View style={{ height: space.m }} />
      <GhostButton label="Try a sample scan instead" onPress={onDemo} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  display: { ...type.display, color: color.textPrimary, marginBottom: space.l },
  heading: { ...type.heading, color: color.textPrimary, marginBottom: space.s },
  body: { ...type.body, color: color.textSecondary, marginBottom: space.m },
  caption: { ...type.caption, color: color.textMuted, marginTop: space.l },
});
