import { Recommendation } from '@skin/knowledge';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, GhostButton, Screen, ScreenHeading, SectionHeading } from '../components';
import { color, space, type } from '../theme';

export function RoutineScreen({
  source,
  recommendation,
  onRestart,
}: {
  source: 'camera' | 'sample';
  recommendation: Recommendation;
  onRestart: () => void;
}) {
  const am = recommendation.routine.filter((s) => s.time === 'am');
  const pm = recommendation.routine.filter((s) => s.time === 'pm');
  return (
    <Screen style={{ paddingHorizontal: 0 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.xl }}>
        <ScreenHeading style={styles.title}>{source === 'sample' ? 'Synthetic sample routine' : 'Your starting routine'}</ScreenHeading>
        {source === 'sample' && (
          <Text style={styles.body}>Synthetic example — these product suggestions are not personalized to you.</Text>
        )}
        <Text style={styles.body}>
          Weeks 1–2 are baseline only. The first active arrives in week 3, twice
          a week — ramping up slowly is what makes it stick.
        </Text>

        {recommendation.toneNotes.map((note) => (
          <Card key={note} style={{ borderColor: color.accentDim }}>
            <Text style={styles.noteText}>{note}</Text>
          </Card>
        ))}

        {(['am', 'pm'] as const).map((time) => (
          <View key={time}>
            <SectionHeading style={styles.heading}>{time === 'am' ? 'Morning' : 'Evening'}</SectionHeading>
            {(time === 'am' ? am : pm).map((s, i) => (
              <Card key={`${time}-${s.slot}-${i}`}>
                <Text style={styles.slot}>{s.slot.toUpperCase()}</Text>
                <Text style={styles.product}>
                  {s.product ? `${s.product.brand} — ${s.product.name}` : s.ingredientRequirement}
                </Text>
                <Text style={styles.caption}>
                  {s.frequencyPerWeek === 7 ? 'daily' : `${s.frequencyPerWeek}×/week`} · {s.rationale}
                </Text>
              </Card>
            ))}
          </View>
        ))}

        <SectionHeading style={styles.heading}>Top picks by concern</SectionHeading>
        {Object.entries(recommendation.productsByConcern).map(([concern, picks]) => (
          <View key={concern}>
            {picks.slice(0, 3).map(({ product, rationale }) => (
              <Card key={product.id}>
                <Text style={styles.product}>{product.brand} — {product.name}</Text>
                <Text style={styles.caption}>{rationale}</Text>
              </Card>
            ))}
          </View>
        ))}

        <Text style={styles.disclaimer}>
          Product data © Open Beauty Facts contributors (ODbL). Suggestions
          describe cosmetic appearance goals and are not medical advice. See a
          dermatologist for anything painful, spreading, or atypical.
        </Text>
        <View style={{ height: space.l }} />
        <GhostButton label="Start over" onPress={onRestart} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, color: color.textPrimary, marginBottom: space.m },
  body: { ...type.body, color: color.textSecondary, marginBottom: space.l },
  heading: { ...type.heading, color: color.textPrimary, marginTop: space.xl, marginBottom: space.m },
  slot: { ...type.caption, color: color.accent, marginBottom: space.xs },
  product: { ...type.body, color: color.textPrimary },
  noteText: { ...type.caption, color: color.textSecondary },
  caption: { ...type.caption, color: color.textMuted, marginTop: space.xs },
  disclaimer: { ...type.caption, color: color.textMuted, marginTop: space.xl },
});
