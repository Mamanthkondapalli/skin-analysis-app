import { QualityReport } from '@skin/vision';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, GhostButton, PrimaryButton, Screen } from '../components';
import { color, space, type } from '../theme';

/** The error state gets the same design attention as results. */
export function RetakeScreen({
  quality,
  onRetake,
  onBack,
}: {
  quality: QualityReport;
  onRetake: () => void;
  onBack: () => void;
}) {
  return (
    <Screen>
      <Text style={styles.title}>Not measurable yet</Text>
      <Text style={styles.body}>
        Nothing was scored from that capture — measuring through these issues
        would produce numbers that look precise but mean nothing.
      </Text>
      <View style={{ height: space.xl }} />
      {quality.issues.map((issue) => (
        <Card key={issue.code}>
          <Text style={styles.issue}>{issue.message}</Text>
        </Card>
      ))}
      <View style={{ flex: 1 }} />
      <PrimaryButton label="Retake" onPress={onRetake} />
      <View style={{ height: space.m }} />
      <GhostButton label="Back to start" onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, color: color.textPrimary, marginBottom: space.m },
  body: { ...type.body, color: color.textSecondary },
  issue: { ...type.body, color: color.textPrimary },
});
