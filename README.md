# Skin Analysis App

A mobile app that scans a face, scores skin across independent concern dimensions,
and generates a rules-based routine with real products — designed as a closed-loop
system that changes its recommendation based on measured outcomes, and **knows when it
cannot measure anything**.

Portfolio project. Not published, not commercial, not medical software.

## Why this is different from "AI reads your skin"

Most apps in this space stop at the scan. The defensible claims here are architectural:

1. **On-device vision.** Capture, quality gate, landmarks, region crops, and attribute
   measurement run locally. The app has no scan-upload or persistent history implementation;
   camera runtimes may create temporary cache files.
2. **Two-stage split.** The vision layer produces skin *attributes*; a separate knowledge
   layer turns attributes into products. The vision code never names a product, so every
   recommendation traces to a stated, testable reason.
3. **Noise-floor honesty.** Every concern has a measured σ from a calibration study.
   Changes smaller than σ are reported as "no measurable change" — never a bare point
   estimate.
4. **Rules, not generation.** The routine is constraint satisfaction (slots, hard
   constraints, ramp-up phases). A conflict checker rejects retinoid+BHA nights,
   benzoyl-peroxide-oxidises-retinol pairings, stacked exfoliants, and over-exfoliation.

## Architecture

```
app/                     Expo (React Native, SDK 57) — dark-first UI
packages/vision/         Pure-TS CV pipeline, zero runtime deps, fully unit-tested
packages/knowledge/      Ingredient KB, INCI normalisation, ranking, conflicts, routine
scripts/build-catalog.mjs    Open Beauty Facts → committed catalog (dev-time only)
scripts/calibration-report.ts  σ-table harness (synthetic demo + real-photo mode)
```

**Flow:** capture → quality gate (dark/bright/glare/blur/pose, each with a designed
retake message) → sclera-based white balance → landmark-driven region masks → per-concern
classical CV measures → attribute vector → skin type (Baumann axes as *rules*, never a
model output) → ranked products + starter routine + conflict check.

| Concern | Method |
|---|---|
| Oiliness | Specular highlight ratio after sclera normalisation (T-zone, cheeks) |
| Dryness | Mid-scale roughness + flake candidates (cheeks, perioral) |
| Redness | Mean CIELAB a\* vs surrounding skin (cheeks, nose) |
| Hyperpigmentation | Patch-median luminance deviation vs regional median (full face) |
| Pores | High-frequency texture energy (nose, cheeks) |
| Fine lines | Oriented edge density with orientation coherence (periorbital, forehead) |
| Skin tone | ITA° from calibrated cheek patch (Del Bino bands) |
| Acne | Classical lesion-candidate detector: a\* blobs filtered by area + circularity |

## Calibration and the σ table

Nothing is reported without a noise floor. The harness runs the full pipeline over
repeated scans of the same face and prints the per-concern σ that gates all reporting:

```
npm run calibrate -- --synthetic          # methodology demo, no real faces
npm run calibrate -- --photos <dir>       # the real study: 40+ JPEGs, same face
```

Synthetic variation study (42 scans across exposure × sensor-noise seeds — a
**methodology demo**, not a real-face σ; the real study is a prerequisite for showing
scores to any user):

| Concern | σ (score points) |
|---|---|
| oiliness | 0.93 |
| dryness | 7.42 |
| redness | 3.52 |
| hyperpigmentation | 1.04 |
| pores | 3.67 |
| fineLines | 0.66 |
| acne | 0.00* |

\* the synthetic study grid injects no lesions, so the acne score is constant — itself a
useful null-case check. Dryness is the noisiest channel under exposure variation, which
is exactly what the σ gate exists to absorb.

## Free datasets used

- **Open Beauty Facts** (ODbL 1.0): 180 products with usable INCI lists fetched at dev
  time into the committed catalog; attribution embedded and shown in-app. Share-alike
  honoured by this public repo. No product images rehosted.
- **Seed set**: 15 hand-verified staples (CeraVe, The Ordinary, Differin, EltaMD…) so
  every routine slot has a known-active product. Ratings left `null`, not fabricated.
- **ACNE04 etc.**: recorded and deliberately *not* used — research-only licences would
  foreclose commercialisation. See `data/LICENSE-DATA.md`.

## Running it

```
npm ci
npm test                 # 61 tests: vision (synthetic-image monotonicity, colour math,
                         # quality gate, σ math) + knowledge (INCI, ranking, conflicts)
npm run typecheck && npm run typecheck:app
npm run smoke:scan      # deterministic quality gate, preview readiness, capture recovery and navigation
cd app && npx expo start # scan the QR with Expo Go (camera needs a physical device)
```

The consent screen offers **"Try a sample scan instead"** which pushes a synthetic face through
the identical pipeline with no camera or personal photo. Results and routine retain the
sample source and explicitly identify the fixture, not personal measurements or
recommendations. Even a rejected sample returns to the consent screen without entering
the camera flow.

### Browser demo (local, no account or camera)

```
npm run build:web
npx playwright install chromium --only-shell  # add --with-deps on Linux if necessary
npm run smoke:web
```

To explore the production bundle interactively, serve `app/dist` on localhost
(for example, `python -m http.server 8000 --bind 127.0.0.1 --directory app/dist`)
and open `http://127.0.0.1:8000`. Choose the synthetic sample.
The smoke runs the exported Expo app in headless Chromium at desktop and narrow
viewports: consent, labeled sample results, non-personal sample routine, restart and
reload. It blocks and reports unexpected HTTP requests during this journey, checks
that the sample does not request the camera or make uploads, and detects runtime errors. This is a synthetic browser journey, not a real-face,
camera hardware, privacy audit or medical accuracy test. CI also runs the export
and browser smoke.

### Camera preview readiness and recovery

Permission alone does not imply that a camera is ready. The app waits for the
[Expo SDK 57 `onCameraReady` callback](https://docs.expo.dev/versions/v57.0.0/sdk/camera/#oncameraready)
before enabling Capture or invoking `takePictureAsync`. One capture may be in
flight per preview. Permission lookup failure still permits an explicit access
request; denied access can be retried or adjusted in settings, and Back stays
available. A preview mount error or an app-defined 12-second startup deadline
returns a recoverable `camera_unavailable` error, without scores or routine.
Try again creates a fresh preview; a late capture promise after Back, mount
failure or disposal cannot hand photo bytes into another scan.

`npm run smoke:scan` runs the shared `app/src/cameraPreview.ts` controller with
injected camera promises/timers: pre-ready and duplicate capture, late ready
or timeout on a closed preview, failed startup, missing photo, Back and
unmount during capture, and retry. `npm run smoke:web` additionally exercises
the **real exported Expo app** at desktop and narrow widths, using a browser
permission fixture and generated canvas `MediaStream` (not a real camera):
failed permission query, rejected request, disabled Capture during startup,
preview mount failure, retry to readiness and Back. Desktop also exercises the
actual startup deadline. These checks verify the app-side handoff and recovery,
not native camera behavior, hardware shutdown or physical acquisition timing.
The deadline does not cancel SDK media acquisition; the app does not claim
secure erasure of temporary camera cache files or a general privacy guarantee.

### Bounded shutter response and safe retry

A ready preview starts a separate 10-second app-side capture deadline when
the shutter is pressed. If the SDK promise is still pending at the deadline,
the app closes the preview and displays a recoverable `capture_timeout`
error; no image is processed and no scores or recommendations are shown.
Back, mount failure and disposal also finish the UI attempt without waiting
for the SDK. Success, rejection and every terminal route clear the deadline,
and a stale timer or late response cannot reopen that scan.

The capture gate is shared for the lifetime of the app runtime, not just a
single preview. The old SDK promise may still be pending after its UI attempt
closes: Try again waits without mounting another camera view, and no new
shutter call begins until the prior promise settles. Back remains usable,
including the camera-free sample path. If the request never settles, fully
close and reopen the app (or reload the web page); Start over alone does not
reset the gate. This is conservative serialization at the app boundary,
not an SDK cancellation mechanism or a hardware shutdown guarantee. Timers
can be deferred while the app/browser is suspended; the timeout is not a
real-time native acquisition SLA. No secure erasure claim is made.

`npm run smoke:scan` forces canceled deadlines, late success and rejection,
a new preview sharing the gate, lifecycle replacement and a synchronous
timer; the UI promise resolves at the simulated deadline while the old SDK
call remains blocked from overlap. The normal `smoke:web` still runs the
unmodified Expo production export through actual shutter/encode/decode.
`npm run smoke:web:capture-fault` builds a separate disposable Expo project
from the same app sources, adding a test-only entrypoint that holds or rejects
the real Expo JPEG response **after encoding**. Desktop/narrow browser cases
exercise the actual timeout screen, no second preview or shutter before
settlement, late success after retry and late rejection after Back/sample,
and a fresh dark retake. The fault entrypoint is absent from the normal app
build. These synthetic fixtures do not simulate native hardware timing.

### Foreground-only camera scan lifecycle

Only an active React Native AppState admits a camera scan or camera retry.
Unknown, unavailable, inactive and background states do not open a camera.
An observed loss of active status during permission lookup/request, preview
startup, shutter response, or queued camera processing immediately invalidates
that scan's stage, abandons pending app-side capture data, and shows the
recoverable `camera_interrupted` route. Returning to the foreground does not
mount a camera or process a previously captured image automatically: choose
Try again to start a fresh preview, or return to start for the synthetic sample.
The sample flow is camera-free and continues independently; completed
results/routines are not erased merely by switching apps.

A pending shutter SDK call still owns the runtime-wide capture gate described
above, so an explicit retry waits until it settles instead of overlapping
another shutter or preview. This is app-level abandonment, not cancellation
of the operating system's permission prompt, native camera request or pending
browser media acquisition. For example, a browser SDK can resolve a stream
after its original view unmounts; the app rejects stale routes but cannot
guarantee shutdown of all late SDK resources. Already-acquired synthetic
preview tracks stop in the browser test on unmount. AppState transitions may
arrive late or be delayed while suspended; the app cannot preempt synchronous
vision work already running or promise secure erasure of SDK cache files.
An iOS permission dialog or other system UI may itself report a non-active
state and require another explicit scan once active. Native timing and
physical camera/permission behavior have not been tested.

`npm run smoke:scan` exercises the production flow controller with initially
inactive admission, duplicate lifecycle signals, stale callbacks, canceled
queued processing, reentrant interruption, fresh retries and unaffected
sample stages. The normal `smoke:web` drives the actual Expo export through
React Native Web's AppState listener using **programmatically simulated
visibility events**, at desktop and narrow widths. It verifies initially
hidden admission, permission and startup late rejections, ready preview
interruption, no automatic reopen, a fresh dark Retake, and the sample path.
The separate `smoke:web:capture-fault` also interrupts a deliberately held
post-encoding JPEG response and tests both late success and rejection,
explicit retry, no extra SDK call while gated, and a fresh capture. Only
synthetic generated media is used. These checks are not evidence of real
background scheduling, native hardware behavior, medical accuracy or privacy
guarantees.

### Keyboard navigation and route focus

The web app moves focus to a meaningful heading when a scan screen opens or
a distinct camera panel replaces it. These headings are programmatically
focusable without adding a stop to Tab navigation. Permission and preview
status updates on the same panel do not refocus the heading. If temporarily
disabling a focused permission button leaves focus on the browser body,
re-enabling it restores that control only when focus is still unclaimed.
Moving to Back while waiting is respected. Primary and secondary buttons show an explicit, high-contrast outline on
focus; the disabled shutter is skipped until ready. The screen titles and
routine subsections also expose heading semantics without forcing native
assistive-technology focus.

In `npm run smoke:web`, the actual production Expo export is exercised with
keyboard Tab, Enter and Space at 1280×900 and 390×844. The browser smoke checks
heading focus and the visible outline across the camera-free sample,
results, routine, restart, camera access and denial, preview error/retry,
retake and recovery. It verifies recovery of lost permission-button focus,
that Back retains focus through both a delayed permission denial and a
ready-preview status change, and the sample
does not request a camera. Only synthetic media is used; native screen
reader announcements, hardware keyboard behavior and general accessibility
conformance have not been assessed.

### Browser shutter and JPEG format contract

Expo web capture defaults to PNG and returns a full data URL, whereas the
vision pipeline decodes JPEG. The app explicitly requests JPEG on web and
accepts the exact JPEG data-URL envelope as well as native raw base64 JPEG.
It rejects malformed base64, other media types and non-JPEG bytes with the
existing recoverable capture-read error; native camera options are unchanged.

The scan smoke verifies equivalent results for raw and wrapped synthetic JPEGs
and rejects malformed or incompatible payloads before scoring. The browser
smoke drives the actual Capture button in the exported Expo app at desktop and
narrow sizes, using generated dark, bright and textured geometric canvas
streams. Dark and bright captures reach quality-guided Retake with no scores
or routine; an accepted textured pattern reaches results and routine, then
another dark capture after restart returns to Retake without stale results.
The test substitutes only synthetic media acquisition, not Expo's shutter,
image encoder, the decoder, scoring or navigation. The pattern is not a face:
acceptance checks the software quality thresholds and handoff, not face
detection, skin measurement, camera hardware or clinical accuracy. No test
uses personal photos or uploads images.


### Shared scan contracts
The app and offline integration smoke share `app/src/scanSession.ts`: the
product path checks capture quality **before** computing any concern scores or
consulting the recommendation catalog. A rejected capture returns only retake
issues; accepted captures return measured attributes and a traceable routine.

`npm run smoke:scan` checks the seeded sample is reproducible with fixed
metadata, has finite bounded scores and a routine without rule conflicts, and
that simulated dark, bright, glare, and blurred captures produce no scores or
recommendations. CI runs this integration smoke separately from the 61 unit
tests and the synthetic calibration harness. The same command exercises the
Expo recovery boundary: missing/empty/throwing capture, corrupt or empty JPEG,
a scan failure, and successful sample/encoded synthetic JPEG plus quality
retake. Failures expose only a stable error code, never raw exception or image
data, and the app offers retry/back instead of hanging on processing.
The app and smoke also share the scan-flow controller in
`app/src/scanFlow.ts`. Each screen's callbacks are tied to its rendered
session revision: a late camera result, duplicate tap, or obsolete retry cannot
change a newer scan, even if navigation returns to the same screen. Results and
retake screens offer an explicit return to the start; Android hardware Back
returns from a screen and discards a deferred scan before synchronous work
begins. The controller releases its pending capture payload when the flow is abandoned;
snapshots do not contain photo bytes. This is not deletion of native camera cache files. Once synchronous vision starts it cannot
be interrupted by a UI event. The smoke forces stale callbacks after discard,
retry, and disposal, using real scan entry points with synthetic images and a
deterministic scheduler. These are software-contract checks, **not** native
camera or hardware Back device tests, real-face measurement, or medical
accuracy evidence.

## Honest limitations (M1)

- Landmarks are template-fit (centred frontal face enforced by the capture overlay).
  The MediaPipe FaceLandmarker dev-build spike is the next scheduled risk item.
- The σ table shipped here is synthetic; the 40+ real-photo study gates any real release.
- Acne detection is classical CV, not learned — see dataset licence notes for why.
- Scores describe **appearance** ("elevated oiliness in the T-zone"), never diagnosis.
  Anything atypical routes to "see a dermatologist", and nothing in scope ever touches
  lesion malignancy.

## Roadmap

- **M2:** routine slot solver, ramp-up state machine, tolerance-gated phase graduation.
- **M3:** baseline storage with capture metadata, matched-condition re-scan gating
  (`conditionsMatch` already ships in the vision package), paired siamese comparison,
  one-change-per-cycle decision policy.
