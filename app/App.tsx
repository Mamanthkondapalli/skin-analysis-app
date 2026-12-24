import { RawImage } from '@skin/vision';
import { Catalog, Recommendation } from '@skin/knowledge';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import catalogJson from '@skin/knowledge/data/catalog.json';
import { decodeJpegBase64 } from './src/decode';
import { createSampleScan, runScanSession, ScanSession } from './src/scanSession';
import { CaptureScreen } from './src/screens/CaptureScreen';
import { ConsentScreen } from './src/screens/ConsentScreen';
import { ProcessingScreen, STEPS } from './src/screens/ProcessingScreen';
import { ResultsScreen } from './src/screens/ResultsScreen';
import { RetakeScreen } from './src/screens/RetakeScreen';
import { RoutineScreen } from './src/screens/RoutineScreen';

const catalog = catalogJson as unknown as Catalog;

type Stage =
  | { name: 'consent' }
  | { name: 'capture' }
  | { name: 'processing'; step: number }
  | ScanSession
  | { name: 'routine'; recommendation: Recommendation };

const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 220));

export default function App() {
  const [stage, setStage] = useState<Stage>({ name: 'consent' });

  const runPipeline = useCallback(async (image: RawImage) => {
    // Show the processing preview before the synchronous scan session runs.
    for (let i = 0; i < STEPS.length; i++) {
      setStage({ name: 'processing', step: i });
      await yieldFrame();
    }
    const session = runScanSession(
      image,
      {
        deviceModel: `${Platform.OS} ${Platform.Version}`,
        flashOn: false,
        timeOfDayHour: new Date().getHours(),
      },
      new Date().toISOString(),
      catalog,
    );
    setStage(session);
  }, []);

  const onCaptured = useCallback(
    (base64: string) => {
      setStage({ name: 'processing', step: 0 });
      // Defer decode so the processing screen paints first.
      setTimeout(() => {
        const image = decodeJpegBase64(base64, 512);
        void runPipeline(image);
      }, 30);
    },
    [runPipeline],
  );

  const onDemo = useCallback(() => {
    setStage({ name: 'processing', step: 0 });
    setTimeout(() => {
      void runPipeline(createSampleScan());
    }, 30);
  }, [runPipeline]);

  return (
    <>
      <StatusBar style="light" />
      {stage.name === 'consent' && (
        <ConsentScreen onAgree={() => setStage({ name: 'capture' })} onDemo={onDemo} />
      )}
      {stage.name === 'capture' && (
        <CaptureScreen onCaptured={onCaptured} onBack={() => setStage({ name: 'consent' })} />
      )}
      {stage.name === 'processing' && <ProcessingScreen activeStep={stage.step} />}
      {stage.name === 'retake' && (
        <RetakeScreen quality={stage.quality} onRetake={() => setStage({ name: 'capture' })} />
      )}
      {stage.name === 'results' && (
        <ResultsScreen
          attributes={stage.attributes}
          recommendation={stage.recommendation}
          onNext={() => setStage({ name: 'routine', recommendation: stage.recommendation })}
        />
      )}
      {stage.name === 'routine' && (
        <RoutineScreen recommendation={stage.recommendation} onRestart={() => setStage({ name: 'consent' })} />
      )}
    </>
  );
}
