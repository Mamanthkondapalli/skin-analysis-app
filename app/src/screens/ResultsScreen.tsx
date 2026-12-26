import { AttributeVector, Concern, toneClass } from '@skin/vision';
import { Recommendation } from '@skin/knowledge';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, GhostButton, PrimaryButton, Screen, ScoreBar } from '../components';
import { color, space, type } from '../theme';

const LABELS: Record<Concern, string> = {
  oiliness: 'Oiliness',
  dryness: 'Dryness',
  redness: 'Redness',
  hyperpigmentation: 'Tone evenness',
  pores: 'Pore visibility',
  fineLines: 'Fine lines',
  acne: 'Blemish activity',
};

const ORDER: Concern[] = [
  'oiliness', 'dryness', 'redness', 'hyperpigmentation', 'pores', 'fineLines', 'acne',
];

export function ResultsScreen({
  attributes,
  recommendation,
  onNext,
  onBack,
}: {
  attributes: AttributeVector;
  recommendation: Recommendation;
  onNext: () => void;
  onBack: () => void;
}) {
  const st = recommendation.skinType;
  return (
    <Screen style={{ paddingHorizontal: 0 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.xl }}>
        <Text style={styles.title}>Your skin today</Text>
        <View style={styles.chips}>
          {[st.oilDry, st.sensitivity, st.pigmentation, st.aging].map((axis) => (
            <View key={axis} style={styles.chip}>
              <Text style={styles.chipLabel}>{axis.replace('_', ' ')}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.caption}>
          Skin tone: {toneClass(attributes.itaDegrees).replace('_', ' ')} (ITA {Math.round(attributes.itaDegrees)}°)
        </Text>
        <View style={{ height: space.l }} />
        {ORDER.map((c) => {
          const v = attributes[c];
          const low = recommendation.lowConfidence.includes(c);
          return (
            <Card key={c}>
              <View style={styles.rowBetween}>
                <Text style={styles.concern}>{LABELS[c]}</Text>
                <Text style={styles.score}>{low ? '—' : Math.round(v.score)}</Text>
              </View>
              {low ? (
                <Text style={styles.captionMuted}>
                  Not enough measurement confidence this scan — not scored.
                </Text>
              ) : (
                <>
                  <ScoreBar score={v.score} confidence={v.confidence} />
                  <Text style={styles.captionMuted}>
                    confidence {Math.round(v.confidence * 100)}%
                  </Text>
                </>
              )}
            </Card>
          );
        })}
        <Text style={styles.caption}>
          Scores describe appearance under today's capture conditions, not a
          medical assessment.
        </Text>
        <View style={{ height: space.xl }} />
        <PrimaryButton label="See your routine" onPress={onNext} />
        <View style={{ height: space.m }} />
        <GhostButton label="Start over" onPress={onBack} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, color: color.textPrimary, marginBottom: space.l },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginBottom: space.m },
  chip: {
    backgroundColor: color.surfaceRaised,
    borderRadius: 999,
    paddingHorizontal: space.m,
    paddingVertical: space.xs,
  },
  chipLabel: { ...type.caption, color: color.textSecondary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  concern: { ...type.heading, color: color.textPrimary },
  score: { ...type.heading, color: color.accent },
  caption: { ...type.caption, color: color.textMuted },
  captionMuted: { ...type.caption, color: color.textMuted, marginTop: space.s },
});
