import { QualityReport } from '@skin/vision';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, GhostButton, PrimaryButton, Screen, ScreenHeading } from '../components';
import { color, space, type } from '../theme';

/** The error state gets the same design attention as results. */
export function RetakeScreen({
  source,
  quality,
  onRetake,
  onBack,
}: {
  source: 'camera' | 'sample';
  quality: QualityReport;
  onRetake: () => void;
  onBack: () => void;
}) {
  return (
    <Screen>
      <ScreenHeading style={styles.title}>{source === 'sample' ? 'Synthetic sample not measurable' : 'Not measurable yet'}</ScreenHeading>
      <Text style={styles.body}>
        {source === 'sample'
          ? 'Nothing was scored from this synthetic sample. Return to the sample options without opening the camera.'
          : 'Nothing was scored from that capture — measuring through these issues would produce numbers that look precise but mean nothing.'}
      </Text>
      <View style={{ height: space.xl }} />
      {quality.issues.map((issue) => (
        <Card key={issue.code}>
          <Text style={styles.issue}>{issue.message}</Text>
        </Card>
      ))}
      <View style={{ flex: 1 }} />
      <PrimaryButton label={source === 'sample' ? 'Back to sample options' : 'Retake'} onPress={onRetake} />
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
