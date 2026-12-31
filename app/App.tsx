import { Catalog } from '@skin/knowledge';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, BackHandler, Platform } from 'react-native';
import catalogJson from '@skin/knowledge/data/catalog.json';
import { runScanAttempt } from './src/scanAttempt';
import { createScanFlow, type FlowAction } from './src/scanFlow';
import { CaptureScreen } from './src/screens/CaptureScreen';
import { ConsentScreen } from './src/screens/ConsentScreen';
import { ProcessingScreen, ScanErrorScreen } from './src/screens/ProcessingScreen';
import { ResultsScreen } from './src/screens/ResultsScreen';
import { RetakeScreen } from './src/screens/RetakeScreen';
import { RoutineScreen } from './src/screens/RoutineScreen';

const catalog = catalogJson as unknown as Catalog;
// Unknown/unavailable AppState is not permission to start a live camera.
const isAppActive = () => AppState.isAvailable && AppState.currentState === 'active';

export default function App() {
  const [flow] = useState(() => createScanFlow({
    cameraInitiallyActive: isAppActive(),
    run: (source) => {
      // Also sample the current state before decoding deferred camera bytes.
      if (source.kind === 'camera' && !isAppActive()) {
        return { name: 'error', code: 'camera_interrupted' };
      }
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
    const lifecycle = AppState.isAvailable ? AppState.addEventListener('change', state => {
      flow.setCameraActive(state === 'active');
    }) : null;
    // Read again after subscribing, closing the initial snapshot/event gap.
    flow.setCameraActive(isAppActive());
    const back = Platform.OS === 'android'
      ? BackHandler.addEventListener('hardwareBackPress', () =>
        flow.dispatch(flow.getSnapshot(), { type: 'back' }))
      : null;
    return () => {
      lifecycle?.remove();
      back?.remove();
      flow.dispose();
    };
  }, [flow]);

  const dispatch = (action: FlowAction) => {
    // An event from an old render cannot exercise the camera after a
    // lifecycle transition, even if React has not unmounted it yet.
    flow.setCameraActive(isAppActive());
    return flow.dispatch(stage, action);
  };
  const backToStart = () => dispatch({ type: 'back' });

  return (
    <>
      <StatusBar style="light" />
      {stage.name === 'consent' && (
        <ConsentScreen
          onAgree={() => dispatch({ type: 'agree' })}
          onDemo={() => dispatch({ type: 'demo' })}
        />
      )}
      {stage.name === 'capture' && (
        <CaptureScreen
          key={stage.revision}
          isCurrent={() => isAppActive() && flow.canUseCamera(stage)}
          onCaptured={(base64) => dispatch({ type: 'captured', base64 })}
          onCaptureFailed={(code) => dispatch({ type: 'capture_failed', code })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'processing' && <ProcessingScreen />}
      {stage.name === 'error' && (
        <ScanErrorScreen
          code={stage.code}
          onRetry={() => dispatch({ type: 'retry' })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'retake' && (
        <RetakeScreen
          source={stage.source}
          quality={stage.quality}
          onRetake={() => dispatch({ type: 'retry' })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'results' && (
        <ResultsScreen
          source={stage.source}
          attributes={stage.attributes}
          recommendation={stage.recommendation}
          onNext={() => dispatch({ type: 'next' })}
          onBack={backToStart}
        />
      )}
      {stage.name === 'routine' && (
        <RoutineScreen recommendation={stage.recommendation} source={stage.source} onRestart={backToStart} />
      )}
    </>
  );
}
