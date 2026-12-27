import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { color, radius, severityColor, space, type } from './theme';

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        pressed && { opacity: 0.85 },
        disabled && { backgroundColor: color.accentDim },
      ]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

export function GhostButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.ghost, pressed && { opacity: 0.7 }]}>
      <Text style={styles.ghostLabel}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Severity bar on the sequential single-hue ramp with a confidence band. */
export function ScoreBar({ score, confidence }: { score: number; confidence: number }) {
  const band = Math.max(2, (1 - confidence) * 20);
  const left = Math.max(0, score - band);
  const width = Math.min(100 - left, band * 2);
  return (
    <View style={styles.track}>
      <View
        style={[styles.band, { left: `${left}%`, width: `${width}%` }]}
      />
      <View
        style={[
          styles.fill,
          { width: `${Math.max(2, score)}%`, backgroundColor: severityColor(score) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: color.bg,
    paddingHorizontal: space.xl,
    paddingTop: space.xxxl + space.l,
    paddingBottom: space.xxl,
  },
  button: {
    backgroundColor: color.accent,
    borderRadius: radius.control,
    paddingVertical: space.l,
    alignItems: 'center',
  },
  buttonLabel: { ...type.label, color: color.bg },
  ghost: {
    borderRadius: radius.control,
    paddingVertical: space.l,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: color.borderStrong,
  },
  ghostLabel: { ...type.label, color: color.textSecondary },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.border,
    padding: space.l,
    marginBottom: space.m,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: color.surfaceRaised,
    overflow: 'hidden',
    marginTop: space.s,
  },
  band: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: color.borderStrong,
    opacity: 0.5,
    borderRadius: 4,
  },
  fill: { height: 8, borderRadius: 4 },
});
