import React, { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { color, radius, severityColor, space, type } from './theme';

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

/**
 * Focus the new route's heading after a web transition. The heading remains
 * outside sequential Tab order; a change to status text does not move focus.
 * Native keeps its semantic header without forcing assistive technology focus.
 */
export function ScreenHeading({ children, style }: { children: string; style: TextStyle }) {
  const heading = useRef<Text>(null);
  useEffect(() => {
    if (Platform.OS === 'web') heading.current?.focus();
  }, [children]);
  // React Native Web's Text supports tabIndex; native Text's type omits
  // that web extension, so pass it only on web.
  const webFocusProps = Platform.OS === 'web' ? { tabIndex: -1 as const } : {};
  return (
    <Text ref={heading} accessibilityRole="header" {...webFocusProps} style={style}>
      {children}
    </Text>
  );
}

/** Subsection headings are discoverable without changing route focus. */
export function SectionHeading({ children, style }: { children: string; style: TextStyle }) {
  const webLevelProps = Platform.OS === 'web' ? { 'aria-level': 2 as const } : {};
  return <Text accessibilityRole="header" {...webLevelProps} style={style}>{children}</Text>;
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  restoreFocusOnEnable = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  restoreFocusOnEnable?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const button = useRef<View>(null);
  const ownsFocus = useRef(false);
  const restoreAfterPress = useRef(false);
  const wasDisabled = useRef(!!disabled);
  useEffect(() => {
    const becameEnabled = wasDisabled.current && !disabled;
    wasDisabled.current = !!disabled;
    if (!becameEnabled) return;
    const restore = restoreAfterPress.current;
    restoreAfterPress.current = false;
    // A disabled browser button may lose focus while its request is pending.
    // Restore just that control on recovery, not if the user moved to Back,
    // another target, or a different route while waiting.
    if (restore && restoreFocusOnEnable && Platform.OS === 'web' &&
        document.visibilityState === 'visible' && document.activeElement === document.body) {
      button.current?.focus();
    }
  }, [disabled, restoreFocusOnEnable]);
  return (
    <Pressable
      ref={button}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={() => {
        restoreAfterPress.current = Platform.OS === 'web' && restoreFocusOnEnable && ownsFocus.current;
        onPress();
      }}
      disabled={disabled}
      onFocus={() => { ownsFocus.current = true; setFocused(true); }}
      onBlur={() => { ownsFocus.current = false; setFocused(false); }}
      style={({ pressed }) => [
        styles.button,
        pressed && { opacity: 0.85 },
        disabled && { backgroundColor: color.accentDim },
        Platform.OS === 'web' && focused && styles.keyboardFocus,
      ]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

export function GhostButton({ label, onPress }: { label: string; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.ghost,
        pressed && { opacity: 0.7 },
        Platform.OS === 'web' && focused && styles.keyboardFocus,
      ]}>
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
  keyboardFocus: {
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineColor: color.textPrimary,
    outlineOffset: 3,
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
