# M1 session design — 2026-08-07

The product spec lives in the pinned project knowledge document ("Skin Analysis App —
Project Knowledge"); its architecture decisions (§2) are treated as approved and are not
restated here. This note records only the session-level decisions made to build M1.

## Decisions

1. **Platform:** Expo SDK 57 (React Native, TypeScript), per spec; web is a non-goal.
   Windows host means no emulator verification — verification is tests + typecheck +
   green CI + Expo Go on a physical device.
2. **CV as pure TS packages.** `@skin/vision` has zero runtime dependencies and runs
   identically in Jest, the calibration harness, and Hermes. This is what makes the CV
   pipeline testable without a device.
3. **Landmarks:** template landmarker behind a `Landmarker` interface. The MediaPipe
   dev-build spike (project risk #1) is deferred out of this session and timeboxed per
   spec. The capture overlay enforces the centred-frontal assumption the template needs.
4. **Datasets:** Open Beauty Facts (ODbL, attributed, share-alike honoured) + a
   15-product hand-verified seed set. ACNE04-class datasets recorded but not used —
   licence findings in `data/LICENSE-DATA.md`. Acne detector is classical CV.
5. **Pixels in RN:** photos decoded with pure-JS `jpeg-js` + box-filter downscale to
   512px; avoids native modules and the deprecated/changed image-manipulator APIs.
6. **No LLM in M1.** Rationale strings are templated from the measurement + KB facts,
   which already satisfies "every recommendation traces to a stated reason". The LLM
   rationale writer (with catalog-id validation) is an M2 add.
7. **Testing strategy:** a seeded synthetic face generator with injectable features;
   every concern gets a monotonicity test. No real face images anywhere in the repo.
8. **Demo mode** ("try a sample scan") pushes a synthetic face through the production
   pipeline so the full flow is demonstrable with no camera.
