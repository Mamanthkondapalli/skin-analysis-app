import {
  AttributeVector,
  measureAll,
  QualityReport,
  RawImage,
  syntheticFace,
  templateLandmarks,
} from '@skin/vision';
import { Catalog, recommend, Recommendation } from '@skin/knowledge';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import catalogJson from '@skin/knowledge/data/catalog.json';
import { decodeJpegBase64 } from './src/decode';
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
  | { name: 'retake'; quality: QualityReport }
  | { name: 'results'; attributes: AttributeVector; recommendation: Recommendation }
  | { name: 'routine'; recommendation: Recommendation };

const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 220));

export default function App() {
  const [stage, setStage] = useState<Stage>({ name: 'consent' });

  const runPipeline = useCallback(async (image: RawImage) => {
    // Step through the processing screen honestly: each tick corresponds to
    // work about to happen; measureAll runs once the sequence completes.
    for (let i = 0; i < STEPS.length; i++) {
      setStage({ name: 'processing', step: i });
      await yieldFrame();
    }
    const lm = templateLandmarks(image.width, image.height);
    const result = measureAll(
      image,
      lm,
      {
        deviceModel: `${Platform.OS} ${Platform.Version}`,
        flashOn: false,
        timeOfDayHour: new Date().getHours(),
      },
      new Date().toISOString(),
    );
    if (!result.quality.ok) {
      setStage({ name: 'retake', quality: result.quality });
      return;
    }
    const rec = recommend(result.attributes, catalog);
    setStage({ name: 'results', attributes: result.attributes, recommendation: rec });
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
      const image = syntheticFace({
        shine: 0.35,
        redness: 0.5,
        darkPatches: 4,
        texture: 0.4,
        lesions: 3,
        seed: 7,
      });
      void runPipeline(image);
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
