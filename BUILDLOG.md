# Build log

## 2026-08-07 — Session 1: M1 vertical slice

**Done**
- Monorepo scaffold: npm workspaces (`packages/vision`, `packages/knowledge`, `app` on Expo SDK 57).
- Vision package end-to-end: CIELAB/ITA colour math, landmark-driven region polygons,
  sclera white balance, quality gate with designed retake messages, seven concern
  measures, classical acne blob detector, σ calibration math, matched-condition gate.
  26 tests, all on synthetic images.
- Knowledge package: 16-active ingredient KB, INCI normalisation + synonym detection,
  spec ranking formula, conflict checker (all hard constraints), Baumann-rules skin
  type, recommender with traceable rationales. 33 tests.
- Catalog: 195 products (180 Open Beauty Facts + 15 seed), committed; CI never
  touches the network.
- App: consent → capture (CameraView + oval overlay) → stepwise processing screen
  (no spinner) → results (severity ramp + confidence bands) → routine. Demo mode
  pushes a synthetic face through the real pipeline.
- Calibration harness with synthetic σ table published in README.

**What broke**
- Acne circularity formula had a spurious ÷4π — every disk failed the roundness
  filter; caught by the monotonicity test.
- OBF catalog put a salicylic-acid cleanser into the daily baseline routine →
  over-exfoliation violation; fixed by excluding harsh actives from baseline slots.
- `create-expo-app` blocked on an interactive git prompt inside the existing repo.

**Next**
- MediaPipe FaceLandmarker spike (dev build + config plugin, 3-day timebox).
- Real 40+ photo calibration study; replace synthetic σ table.
- On-device perf pass: measureAll on a 512px frame should stay under ~1s on Hermes.
