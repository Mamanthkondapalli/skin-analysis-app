import { Catalog, Recommendation } from '@skin/knowledge';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import catalogJson from '@skin/knowledge/data/catalog.json';
import { runScanAttempt, ScanError, ScanSource } from './src/scanAttempt';
import { ScanSession } from './src/scanSession';
import { CaptureScreen } from './src/screens/CaptureScreen';
import { ConsentScreen } from './src/screens/ConsentScreen';
import { ProcessingScreen, ScanErrorScreen } from './src/screens/ProcessingScreen';
import { ResultsScreen } from './src/screens/ResultsScreen';
import { RetakeScreen } from './src/screens/RetakeScreen';
import { RoutineScreen } from './src/screens/RoutineScreen';

const catalog = catalogJson as unknown as Catalog;

type Stage =
  | { name: 'consent' }
  | { name: 'capture' }
  | { name: 'processing' }
  | (ScanError & { retry: 'capture' | 'consent' })
  | ScanSession
  | { name: 'routine'; recommendation: Recommendation };

export default function App() {
  const [stage, setStage] = useState<Stage>({ name: 'consent' });
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef<Stage['name']>('consent');
  const transition = useCallback((next: Stage) => {
    current.current = next.name;
    setStage(next);
  }, []);

  useEffect(() => () => {
    if (pending.current !== null) {
      clearTimeout(pending.current);
      pending.current = null;
    }
  }, []);

  const startAttempt = useCallback((source: ScanSource) => {
    const expected = source.kind === 'camera' ? 'capture' : 'consent';
    if (pending.current !== null || current.current !== expected) return;
    transition({ name: 'processing' });
    // Give the processing preview a chance to paint before synchronous CV.
    pending.current = setTimeout(() => {
      pending.current = null;
      if (current.current !== 'processing') return;
      const now = new Date();
      const result = runScanAttempt(
        source,
        {
          deviceModel: `${Platform.OS} ${Platform.Version}`,
          flashOn: false,
          timeOfDayHour: now.getHours(),
        },
        now.toISOString(),
        catalog,
      );
      transition(result.name === 'error'
        ? { ...result, retry: source.kind === 'camera' ? 'capture' : 'consent' }
        : result);
    }, 30);
  }, [transition]);

  const onCaptured = (base64: string) => startAttempt({ kind: 'camera', base64 });
  const onDemo = () => startAttempt({ kind: 'sample' });

  return (
    <>
      <StatusBar style="light" />
      {stage.name === 'consent' && (
        <ConsentScreen
          onAgree={() => {
            if (current.current === 'consent') transition({ name: 'capture' });
          }}
          onDemo={onDemo}
        />
      )}
      {stage.name === 'capture' && (
        <CaptureScreen
          onCaptured={onCaptured}
          onCaptureFailed={() => {
            if (current.current === 'capture') transition({ name: 'error', code: 'capture_failed', retry: 'capture' });
          }}
          onBack={() => {
            if (current.current === 'capture') transition({ name: 'consent' });
          }}
        />
      )}
      {stage.name === 'processing' && <ProcessingScreen />}
      {stage.name === 'error' && (
        <ScanErrorScreen
          code={stage.code}
          onRetry={() => transition(stage.retry === 'capture' ? { name: 'capture' } : { name: 'consent' })}
          onBack={() => transition({ name: 'consent' })}
        />
      )}
      {stage.name === 'retake' && (
        <RetakeScreen quality={stage.quality} onRetake={() => transition({ name: 'capture' })} />
      )}
      {stage.name === 'results' && (
        <ResultsScreen
          attributes={stage.attributes}
          recommendation={stage.recommendation}
          onNext={() => transition({ name: 'routine', recommendation: stage.recommendation })}
        />
      )}
      {stage.name === 'routine' && (
        <RoutineScreen recommendation={stage.recommendation} onRestart={() => transition({ name: 'consent' })} />
      )}
    </>
  );
}
