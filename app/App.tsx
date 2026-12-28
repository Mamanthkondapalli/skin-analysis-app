import { Catalog } from '@skin/knowledge';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { BackHandler, Platform } from 'react-native';
import catalogJson from '@skin/knowledge/data/catalog.json';
import { runScanAttempt } from './src/scanAttempt';
import { createScanFlow } from './src/scanFlow';
import { CaptureScreen } from './src/screens/CaptureScreen';
import { ConsentScreen } from './src/screens/ConsentScreen';
import { ProcessingScreen, ScanErrorScreen } from './src/screens/ProcessingScreen';
import { ResultsScreen } from './src/screens/ResultsScreen';
import { RetakeScreen } from './src/screens/RetakeScreen';
import { RoutineScreen } from './src/screens/RoutineScreen';

const catalog = catalogJson as unknown as Catalog;

export default function App() {
  const [flow] = useState(() => createScanFlow({
    run: (source) => {
      const now = new Date();
      return runScanAttempt(
        source,
        {
          deviceModel: `${Platform.OS} ${Platform.Version}`,
          flashOn: false,
          timeOfDayHour: now.getHours(),
        },
        now.toISOString(),
        catalog,
      );
    },
    schedule: (callback) => {
      // Let the processing preview paint before synchronous vision work.
      const timer = setTimeout(callback, 30);
      return () => clearTimeout(timer);
    },
  }));
  const stage = useSyncExternalStore(flow.subscribe, flow.getSnapshot, flow.getSnapshot);

  useEffect(() => {
    flow.activate();
    const back = Platform.OS === 'android'
      ? BackHandler.addEventListener('hardwareBackPress', () =>
        flow.dispatch(flow.getSnapshot(), { type: 'back' }))
      : null;
    return () => {
      back?.remove();
      flow.dispose();
    };
  }, [flow]);

  const backToStart = () => flow.dispatch(stage, { type: 'back' });

  return (
    <>
      <StatusBar style="light" />
      {stage.name === 'consent' && (
        <ConsentScreen
          onAgree={() => flow.dispatch(stage, { type: 'agree' })}
          onDemo={() => flow.dispatch(stage, { type: 'demo' })}
        />
      )}
      {stage.name === 'capture' && (
        <CaptureScreen
          key={stage.revision}
          onCaptured={(base64) => flow.dispatch(stage, { type: 'captured', base64 })}
          onCaptureFailed={(code) => flow.dispatch(stage, { type: 'capture_failed', code })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'processing' && <ProcessingScreen />}
      {stage.name === 'error' && (
        <ScanErrorScreen
          code={stage.code}
          onRetry={() => flow.dispatch(stage, { type: 'retry' })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'retake' && (
        <RetakeScreen
          source={stage.source}
          quality={stage.quality}
          onRetake={() => flow.dispatch(stage, { type: 'retry' })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'results' && (
        <ResultsScreen
          source={stage.source}
          attributes={stage.attributes}
          recommendation={stage.recommendation}
          onNext={() => flow.dispatch(stage, { type: 'next' })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'routine' && (
        <RoutineScreen recommendation={stage.recommendation} source={stage.source} onRestart={backToStart} />
      )}
    </>
  );
}
