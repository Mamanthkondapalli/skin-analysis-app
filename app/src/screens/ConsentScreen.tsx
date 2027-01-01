import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GhostButton, PrimaryButton, Screen, ScreenHeading, SectionHeading } from '../components';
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
      <ScreenHeading style={styles.display}>Skin analysis</ScreenHeading>
      <Text style={styles.body}>
        This app measures how your skin looks — oiliness, redness, texture, tone
        evenness — and suggests a routine you can grow into safely.
      </Text>
      <View style={{ height: space.xl }} />
      <SectionHeading style={styles.heading}>Before you scan</SectionHeading>
      <Text style={styles.body}>
        The app processes captures locally and does not upload scan data or save
        a scan history. Camera runtimes may create temporary cache files.
      </Text>
      <Text style={styles.body}>
        Camera scans create measurements derived from face geometry. By
        agreeing, you consent to that local processing. The synthetic sample
        needs no camera or personal photo.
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
