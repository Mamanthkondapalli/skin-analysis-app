import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Screen } from '../components';
import { color, space, type } from '../theme';

/**
 * No spinner. The steps shown are the steps actually running — the pipeline
 * yields between measurements so each region illuminates as it is measured.
 */
export const STEPS = [
  'Settling landmarks',
  'White balance from sclera',
  'T-zone — oiliness',
  'Cheeks — redness',
  'Cheeks — dryness',
  'Full face — tone evenness',
  'Nose — pore texture',
  'Periorbital — fine lines',
  'Full face — blemish activity',
] as const;

export function ProcessingScreen({ activeStep }: { activeStep: number }) {
  const [dots, setDots] = useState('');
  useEffect(() => {
    const t = setInterval(() => setDots((d) => (d.length >= 3 ? '' : d + '.')), 350);
    return () => clearInterval(t);
  }, []);

  return (
    <Screen>
      <Text style={styles.title}>Measuring{dots}</Text>
      <View style={{ height: space.xl }} />
      {STEPS.map((label, i) => {
        const state = i < activeStep ? 'done' : i === activeStep ? 'active' : 'pending';
        return (
          <View key={label} style={styles.row}>
            <View
              style={[
                styles.dot,
                state === 'done' && { backgroundColor: color.accentDim },
                state === 'active' && { backgroundColor: color.accent },
              ]}
            />
            <Text
              style={[
                styles.step,
                state === 'active' && { color: color.textPrimary },
                state === 'done' && { color: color.textSecondary },
              ]}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, color: color.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: space.l },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: color.surfaceRaised,
    marginRight: space.m,
  },
  step: { ...type.body, color: color.textMuted },
});
