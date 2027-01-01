// Exercise the actual Expo production export, not a recreation of the UI.
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const captureFault = process.argv[2] === '--capture-fault';
const dist = captureFault ? resolve(process.argv[3]) : resolve(dirname(fileURLToPath(import.meta.url)), '../app/dist');
await stat(resolve(dist, 'index.html'));
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.css': 'text/css',
};
const server = createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405).end();
      return;
    }
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(dist, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(dist + sep)) {
      response.writeHead(404).end();
      return;
    }
    const data = await readFile(file);
    response.writeHead(200, { 'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream' });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({
    // Synthetic device only: never open a real camera in automated tests.
    args: ['--use-fake-device-for-media-stream'],
    // Optional local system browser; CI uses Playwright's pinned headless shell.
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    try {
      const unexpected = [];
      await context.route('**/*', async route => {
        const request = route.request();
        if (new URL(request.url()).origin !== origin || !['GET', 'HEAD'].includes(request.method())) {
          unexpected.push(`unexpected request: ${request.method()} ${request.url()}`);
          await route.abort();
        } else {
          await route.continue();
        }
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', error => unexpected.push(`page error: ${error.message}`));
      page.on('response', response => {
        if (!response.ok()) unexpected.push(`HTTP ${response.status()}: ${response.url()}`);
      });
      await page.addInitScript(() => {
        // Deterministic visibility delivery through React Native Web's real
        // AppState listener, not an assertion about browser/OS suspension.
        let visibility = new URL(location.href).searchParams.has('fixture-hidden') ? 'hidden' : 'visible';
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibility === 'hidden' });
        window.setFixtureVisibility = next => {
          visibility = next;
          document.dispatchEvent(new Event('visibilitychange'));
        };
        window.cameraRequests = 0;
        window.cameraMode = 'deny';
        window.failCameraQuery = false;
        const query = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = async descriptor => {
          if (descriptor.name === 'camera' && window.failCameraQuery) throw new Error('Fixture permission query failed');
          return query(descriptor);
        };
        if (navigator.mediaDevices) {
          navigator.mediaDevices.getUserMedia = async () => {
            window.cameraRequests++;
            const mode = window.cameraMode;
            if (mode === 'deny') throw new DOMException('Fixture rejected access', 'NotAllowedError');
            // Release explicitly after asserting the actual app's waiting UI.
            await new Promise(resolve => { window.releaseCamera = resolve; });
            if (mode === 'mount-error') throw new DOMException('Fixture preview failed', 'NotReadableError');
            if (mode === 'held-deny') throw new DOMException('Fixture rejected access after waiting', 'NotAllowedError');
            // Real browser MediaStream carrying only a generated canvas frame.
            // This works in headless CI without a device or fixture photo.
            const canvas = document.createElement('canvas');
            canvas.width = 320;
            canvas.height = 240;
            const ctx = canvas.getContext('2d');
            const paint = () => {
              if (mode === 'textured') {
                // High contrast, neutral geometric pattern: no face or photo.
                for (let y = 0; y < canvas.height; y += 4) {
                  for (let x = 0; x < canvas.width; x += 4) {
                    ctx.fillStyle = ((x + y) / 4) % 2 ? '#737373' : '#a5a5a5';
                    ctx.fillRect(x, y, 4, 4);
                  }
                }
              } else {
                ctx.fillStyle = mode === 'dark' ? '#202020' : mode === 'bright' ? '#f8f8f8' : '#7e8799';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
              }
            };
            paint();
            const stream = canvas.captureStream(10);
            const track = stream.getVideoTracks()[0];
            window.lastCameraTrack = track;
            const timer = setInterval(() => {
              if (track.readyState === 'ended') clearInterval(timer);
              else paint();
            }, 100);
            return stream;
          };
        }
      });

      const button = name => page.getByRole('button', { name, exact: true });
      const visible = text => page.getByText(text, { exact: true }).waitFor({ state: 'visible' });
      const hidden = text => page.getByText(text, { exact: true }).waitFor({ state: 'hidden' });
      const checkWidth = async () => {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          'Unexpected horizontal page overflow');
      };
      // Keyboard-only route navigation through real focus and role semantics.
      // Headings receive route focus but must not become a sequential tab stop.
      const focusedHeading = async name => {
        const heading = page.getByRole('heading', { name, exact: true });
        await heading.waitFor({ state: 'visible' });
        await page.waitForFunction(text => document.activeElement?.textContent === text, name);
        assert.equal(await heading.evaluate(el => el === document.activeElement && el.tabIndex === -1), true,
          `Expected new route heading focus: ${name}`);
      };
      const focusedButton = async name => {
        const target = button(name);
        await page.waitForFunction(label => document.activeElement?.textContent === label, name);
        assert.equal(await target.evaluate(el => el === document.activeElement), true, `Expected focus: ${name}`);
        // Assert the app's explicit high-contrast outline, not just browser
        // focus state or a CSS class. The ring does not modify layout.
        await page.waitForFunction(label => {
          const element = document.activeElement;
          if (element?.textContent !== label) return false;
          const style = getComputedStyle(element);
          return style.outlineStyle === 'solid' && style.outlineWidth === '2px' &&
            style.outlineOffset === '3px' && style.outlineColor === 'rgb(242, 239, 234)';
        }, name);
      };
      const tabTo = async name => {
        const target = button(name);
        for (let steps = 0; steps < 5 && !await target.evaluate(el => el === document.activeElement); steps++) {
          await page.keyboard.press('Tab');
        }
        await focusedButton(name);
      };
      const keyAction = async (name, key = 'Enter') => {
        await tabTo(name);
        await page.keyboard.press(key);
      };
      const setVisibility = state => page.evaluate(state => window.setFixtureVisibility(state), state);
      const expectInterrupted = async () => {
        await visible("Scan couldn't finish");
        await visible('The camera scan was interrupted because the app was not active. Return to the app and choose Try again for a fresh scan.');
        await visible('No scores or recommendations are available for this attempt.');
        await hidden('Your skin today');
        await hidden('Your starting routine');
        await hidden('Oiliness');
        assert.equal(await page.locator('video').count(), 0);
        await checkWidth();
      };
      const openReadyPreview = async (mode, action) => {
        await page.evaluate(mode => {
          window.cameraMode = mode;
          window.releaseCamera = undefined;
        }, mode);
        await button(action).click();
        await visible('Waiting for camera preview…');
        await page.waitForFunction(() => typeof window.releaseCamera === 'function');
        await page.evaluate(() => window.releaseCamera());
        await visible('Camera preview ready');
        await page.waitForFunction(() => [...document.querySelectorAll('video')].some(video =>
          video.videoWidth === 320 && video.videoHeight === 240 && video.readyState === video.HAVE_ENOUGH_DATA));
      };
      await page.goto(origin);
      await button('Try a sample scan instead').waitFor();
      await checkWidth();

      if (captureFault) {
        // The throwaway fixture wraps the actual Expo camera response after
        // encoding. No fault hook is included in the normal production export.
        await context.grantPermissions(['camera'], { origin });
        await page.evaluate(() => {
          window.cameraMode = 'textured';
          window.captureFault.hold = true;
          window.releaseCamera = undefined;
        });
        await button('I agree — start scan').click();
        await visible('Waiting for camera preview…');
        await page.waitForFunction(() => typeof window.releaseCamera === 'function');
        await page.evaluate(() => window.releaseCamera());
        await visible('Camera preview ready');
        await page.waitForFunction(() => [...document.querySelectorAll('video')].some(video =>
          video.videoWidth === 320 && video.videoHeight === 240 && video.readyState === video.HAVE_ENOUGH_DATA));
        await button('Capture').click();
        await visible('Finishing capture…');
        assert.equal(await button('Capturing…').isDisabled(), true);
        await page.waitForFunction(() => typeof window.captureFault.release === 'function');
        await visible("Scan couldn't finish");
        await visible('The camera took too long to return a photo. Try again when the previous capture finishes, or return to start. If it never responds, close and reopen the app or reload the web page.');
        await visible('No scores or recommendations are available for this attempt.');
        await hidden('Your skin today');
        await hidden('Your starting routine');
        await hidden('Oiliness');
        await checkWidth();
        const requests = await page.evaluate(() => window.cameraRequests);
        assert.equal(await page.evaluate(() => window.captureFault.calls), 1);
        await button('Try again').click();
        await visible('Waiting for previous capture');
        assert.equal(await button('Capture').count(), 0);
        assert.equal(await page.evaluate(() => window.cameraRequests), requests);
        assert.equal(await page.evaluate(() => window.captureFault.calls), 1);
        assert.equal(await page.locator('video').count(), 0);
        await checkWidth();

        if (viewport.width === 390) {
          // Navigate away while the old capture hangs. A late rejection
          // must neither reopen the camera nor replace sample results.
          await button('Back').click();
          await button('Try a sample scan instead').click();
          await visible('Synthetic sample results');
          await page.evaluate(() => { window.captureFault.release(true); });
          await visible('Synthetic sample results');
          await hidden('Your skin today');
          await button('See sample routine').click();
          await visible('Synthetic sample routine');
          await button('Start over').click();
          await page.evaluate(() => {
            window.cameraMode = 'dark'; window.releaseCamera = undefined;
            window.captureFault.hold = false;
          });
          await button('I agree — start scan').click();
        } else {
          // A late success is discarded. Once it settles, the pending
          // retry may start a fresh preview, but never hand off old bytes.
          await page.evaluate(() => {
            window.cameraMode = 'dark'; window.releaseCamera = undefined;
            window.captureFault.hold = false;
            window.captureFault.release(false);
          });
        }
        await visible('Waiting for camera preview…');
        await page.waitForFunction(() => typeof window.releaseCamera === 'function');
        await hidden('Your skin today');
        assert.equal(await page.evaluate(() => window.captureFault.calls), 1);
        await page.evaluate(() => window.releaseCamera());
        await visible('Camera preview ready');
        await page.waitForFunction(() => [...document.querySelectorAll('video')].some(video =>
          video.videoWidth === 320 && video.videoHeight === 240 && video.readyState === video.HAVE_ENOUGH_DATA));
        await button('Capture').click();
        await visible('Not measurable yet');
        await visible('Move to better lighting — the image is too dark to measure.');
        await hidden('Your skin today');
        await hidden('Your starting routine');
        assert.equal(await page.evaluate(() => window.captureFault.calls), 2);
        await checkWidth();
        assert.deepEqual(unexpected, []);
        console.log(`WEB CAPTURE DEADLINE PASS: ${viewport.width}×${viewport.height}, SDK response held, no overlapping capture or camera mount, ${viewport.width === 390 ? 'late rejection after Back/sample' : 'late success after retry'} ignored, fresh dark capture retake`);
        // A separate actual held JPEG capture is interrupted by an AppState
        // visibility signal, not by the 10-second deadline. Preserve the
        // same cross-preview SDK promise gate and explicit recovery.
        await page.evaluate(() => { window.captureFault.hold = true; });
        await openReadyPreview('textured', 'Retake');
        await button('Capture').click();
        await visible('Finishing capture…');
        await page.waitForFunction(() => typeof window.captureFault.release === 'function');
        const interruptedRequests = await page.evaluate(() => window.cameraRequests);
        const interruptedCalls = await page.evaluate(() => window.captureFault.calls);
        await setVisibility('hidden');
        await expectInterrupted();
        await button('Try again').click(); // deliberately simulate a stale/background action
        await expectInterrupted();
        assert.equal(await page.evaluate(() => window.cameraRequests), interruptedRequests);
        assert.equal(await page.evaluate(() => window.captureFault.calls), interruptedCalls);
        await setVisibility('visible');
        await expectInterrupted(); // foreground is not consent to restart
        assert.equal(await page.evaluate(() => window.cameraRequests), interruptedRequests);
        await button('Try again').click();
        await visible('Waiting for previous capture');
        assert.equal(await page.locator('video').count(), 0);
        assert.equal(await page.evaluate(() => window.cameraRequests), interruptedRequests);
        assert.equal(await page.evaluate(() => window.captureFault.calls), interruptedCalls);

        if (viewport.width === 390) {
          // Late rejection while viewing sample must not overwrite it.
          await button('Back').click();
          await button('Try a sample scan instead').click();
          await visible('Synthetic sample results');
          await page.evaluate(() => window.captureFault.release(true));
          await visible('Synthetic sample results');
          await button('See sample routine').click();
          await visible('Synthetic sample routine');
          await button('Start over').click();
          await page.evaluate(() => { window.captureFault.hold = false; });
          await openReadyPreview('dark', 'I agree — start scan');
        } else {
          // Late success after explicit retry may release the shared gate,
          // not hand over the abandoned capture's image.
          await page.evaluate(() => {
            window.cameraMode = 'dark'; window.releaseCamera = undefined;
            window.captureFault.hold = false;
            window.captureFault.release(false);
          });
          await visible('Waiting for camera preview…');
          await page.waitForFunction(() => typeof window.releaseCamera === 'function');
          await hidden('Your skin today');
          await page.evaluate(() => window.releaseCamera());
          await visible('Camera preview ready');
          await page.waitForFunction(() => [...document.querySelectorAll('video')].some(video =>
            video.videoWidth === 320 && video.videoHeight === 240 && video.readyState === video.HAVE_ENOUGH_DATA));
        }
        await button('Capture').click();
        await visible('Not measurable yet');
        await visible('Move to better lighting — the image is too dark to measure.');
        await hidden('Your skin today');
        await hidden('Your starting routine');
        assert.equal(await page.evaluate(() => window.captureFault.calls), interruptedCalls + 1);
        assert.equal(await page.evaluate(() => window.cameraRequests), interruptedRequests + 1);
        await checkWidth();
        assert.deepEqual(unexpected, []);
        console.log(`WEB CAPTURE INTERRUPTION PASS: ${viewport.width}×${viewport.height}, synthetic visibility interrupted held JPEG, no automatic reopen, hidden retry blocked, shared gate and late ${viewport.width === 390 ? 'rejection after sample' : 'success after retry'} safe, fresh dark retake`);
        continue;
      }

      await focusedHeading('Skin analysis');
      await page.getByRole('heading', { name: 'Before you scan', level: 2 }).waitFor();
      await page.keyboard.press('Tab');
      await focusedButton('I agree — start scan');
      await page.keyboard.press('Tab');
      await focusedButton('Try a sample scan instead');
      await page.keyboard.press('Space');
      await focusedHeading('Synthetic sample results');
      await visible('Synthetic sample results');
      await visible('Synthetic example — not measurements of your skin.');
      await hidden('Your skin today');
      await checkWidth();
      await keyAction('See sample routine');
      await focusedHeading('Synthetic sample routine');
      await visible('Synthetic sample routine');
      await visible('Synthetic example — these product suggestions are not personalized to you.');
      await hidden('Your starting routine');
      for (const name of ['Morning', 'Evening', 'Top picks by concern']) {
        await page.getByRole('heading', { name, exact: true, level: 2 }).waitFor();
      }
      await checkWidth();
      await keyAction('Start over', 'Space');
      await focusedHeading('Skin analysis');
      await button('Try a sample scan instead').waitFor();
      await hidden('Synthetic sample routine');
      await hidden('Synthetic sample results');
      assert.equal(await page.evaluate(() => window.cameraRequests), 0);

      // Repeated sample, then reload: no persisted scan state should restore.
      await button('Try a sample scan instead').click();
      await visible('Synthetic sample results');
      assert.equal(await page.evaluate(() => window.cameraRequests), 0);
      await page.reload();
      await button('Try a sample scan instead').waitFor();
      await hidden('Synthetic sample results');
      assert.equal(await page.evaluate(() => window.cameraRequests), 0);
      assert.deepEqual(unexpected, []);
      console.log(`WEB SAMPLE PASS: ${viewport.width}×${viewport.height}, keyboard Tab/Enter/Space, visible focus, heading focus across sample/routine/restart, reload, no camera or unexpected requests`);

      // A failed status lookup still allows an explicit request; its rejection
      // remains recoverable and opens no preview.
      await page.evaluate(() => { window.failCameraQuery = true; });
      await focusedHeading('Skin analysis');
      await keyAction('I agree — start scan');
      await focusedHeading('Camera access');
      await visible('Camera access');
      await visible('Camera access could not be checked. You can request it directly.');
      await keyAction('Allow camera');
      await visible('Camera access was denied. Try again or check your settings.');
      // A temporary disabled state may blur the focused permission button.
      // Recovery restores it only when focus was lost to the page body.
      await focusedButton('Allow camera');
      assert.equal(await page.evaluate(() => window.cameraRequests), 1);
      await hidden('Waiting for camera preview…');
      await keyAction('Back');
      await focusedHeading('Skin analysis');
      await button('Try a sample scan instead').waitFor();

      // On the same permission panel, delayed status changes must not
      // interrupt a user's decision to focus Back while a request waits.
      await page.evaluate(() => { window.cameraMode = 'held-deny'; window.releaseCamera = undefined; });
      await keyAction('I agree — start scan');
      await focusedHeading('Camera access');
      await visible('Camera access could not be checked. You can request it directly.');
      await keyAction('Allow camera');
      await page.waitForFunction(() => typeof window.releaseCamera === 'function');
      assert.equal(await button('Requesting access…').isDisabled(), true);
      await tabTo('Back');
      await page.evaluate(() => window.releaseCamera());
      await visible('Camera access was denied. Try again or check your settings.');
      await focusedButton('Back');
      await page.keyboard.press('Enter');
      await focusedHeading('Skin analysis');
      await button('Try a sample scan instead').waitFor();

      // A permission request can outlive the original screen. Hold the
      // synthetic permission provider, interrupt, then deliver its rejection.
      await page.evaluate(() => { window.cameraMode = 'mount-error'; window.releaseCamera = undefined; });
      await button('I agree — start scan').click();
      await visible('Camera access could not be checked. You can request it directly.');
      await button('Allow camera').click();
      await page.waitForFunction(() => typeof window.releaseCamera === 'function');
      const permissionRequests = await page.evaluate(() => window.cameraRequests);
      await setVisibility('hidden');
      await expectInterrupted();
      await page.evaluate(() => window.releaseCamera());
      await setVisibility('visible');
      await expectInterrupted();
      assert.equal(await page.evaluate(() => window.cameraRequests), permissionRequests);
      await button('Back to start').click();
      await button('Try a sample scan instead').waitFor();

      // Grant Chromium permission, but make actual Expo preview acquisition
      // fail after a held getUserMedia promise. No real device or image used.
      await context.grantPermissions(['camera'], { origin });
      await page.evaluate(() => { window.failCameraQuery = false; window.cameraMode = 'mount-error'; window.releaseCamera = undefined; });
      await button('I agree — start scan').click();
      await visible('Waiting for camera preview…');
      assert.equal(await button('Starting camera…').isDisabled(), true);
      await page.waitForFunction(() => typeof window.releaseCamera === 'function');
      // Verify the bounded real startup timeout once at desktop size. The
      // stalled synthetic request is rejected only after the timeout wins.
      if (viewport.width === 1280) {
        await visible("Scan couldn't finish");
        await visible('The camera preview could not start. Check camera access and try again.');
        await page.evaluate(() => { window.releaseCamera(); window.releaseCamera = undefined; });
        await button('Try again').click();
        await visible('Waiting for camera preview…');
        assert.equal(await button('Starting camera…').isDisabled(), true);
        await page.waitForFunction(() => typeof window.releaseCamera === 'function');
        console.log('WEB CAMERA TIMEOUT PASS: stalled preview returns recoverable error');
      }
      await page.evaluate(() => window.releaseCamera());
      await visible("Scan couldn't finish");
      await visible('The camera preview could not start. Check camera access and try again.');
      await visible('No scores or recommendations are available for this attempt.');
      await hidden('Your skin today');
      await checkWidth();

      // Retrying creates a new preview, still disabled until Expo's ready event.
      await focusedHeading("Scan couldn't finish");
      await page.evaluate(() => { window.cameraMode = 'ready'; window.releaseCamera = undefined; });
      await keyAction('Try again');
      await focusedHeading('Camera preview');
      await visible('Waiting for camera preview…');
      assert.equal(await button('Starting camera…').isDisabled(), true);
      // A single Tab skips the disabled shutter; a later status update must
      // not steal focus back to the heading or newly enabled button.
      await page.keyboard.press('Tab');
      await focusedButton('Back');
      await page.waitForFunction(() => typeof window.releaseCamera === 'function');
      await page.evaluate(() => window.releaseCamera());
      await visible('Camera preview ready');
      assert.equal(await button('Capture').isEnabled(), true);
      await focusedButton('Back');
      await checkWidth();
      await page.keyboard.press('Enter');
      await focusedHeading('Skin analysis');
      await button('Try a sample scan instead').waitFor();
      await hidden('Camera preview ready');
      assert.deepEqual(unexpected, []);
      console.log(`WEB CAMERA PASS: ${viewport.width}×${viewport.height}, failed lookup/rejected access, disabled startup, preview error, synthetic-stream retry ready, Back`);

      // Actual Expo shutter, JPEG encode/decode and shared CV quality gate.
      // Only the synthetic media acquisition is replaced: not takePictureAsync,
      // canvas encoding, decoder, inference or app routing.
      const capture = async (mode, action, keyboard = false) => {
        const before = await page.evaluate(() => window.cameraRequests);
        await page.evaluate(mode => {
          window.cameraMode = mode;
          window.releaseCamera = undefined;
        }, mode);
        if (keyboard) await keyAction(action);
        else await button(action).click();
        await focusedHeading('Camera preview');
        await visible('Waiting for camera preview…');
        assert.equal(await button('Starting camera…').isDisabled(), true);
        await page.waitForFunction(() => typeof window.releaseCamera === 'function');
        await page.evaluate(() => window.releaseCamera());
        await visible('Camera preview ready');
        await page.waitForFunction(() => [...document.querySelectorAll('video')].some(video =>
          video.videoWidth === 320 && video.videoHeight === 240 && video.readyState === video.HAVE_ENOUGH_DATA));
        assert.equal(await page.evaluate(() => window.cameraRequests), before + 1);
        if (keyboard) await keyAction('Capture', 'Space');
        else await button('Capture').click();
      };
      const expectRetake = async message => {
        await focusedHeading('Not measurable yet');
        await visible('Not measurable yet');
        await visible(message);
        await visible('Nothing was scored from that capture — measuring through these issues would produce numbers that look precise but mean nothing.');
        await hidden('Your skin today');
        await hidden('Oiliness');
        await hidden('Your starting routine');
        assert.equal(await button('See your routine').count(), 0);
        await checkWidth();
      };
      const darkMessage = 'Move to better lighting — the image is too dark to measure.';
      await capture('dark', 'I agree — start scan', true);
      await expectRetake(darkMessage);
      await capture('bright', 'Retake', true);
      await expectRetake('The image is overexposed. Step away from direct light.');
      await capture('textured', 'Retake');
      await focusedHeading('Your skin today');
      await visible('Your skin today');
      await visible('Oiliness');
      await hidden('Not measurable yet');
      await hidden('Synthetic sample results');
      await checkWidth();
      await keyAction('See your routine');
      await focusedHeading('Your starting routine');
      await visible('Your starting routine');
      await visible('Morning');
      await visible('Evening');
      await checkWidth();
      await keyAction('Start over');
      await focusedHeading('Skin analysis');
      await button('Try a sample scan instead').waitFor();
      await capture('dark', 'I agree — start scan');
      await expectRetake(darkMessage);
      // The secondary recovery control is also keyboard reachable.
      await keyAction('Back to start');
      await focusedHeading('Skin analysis');
      await button('Try a sample scan instead').waitFor();
      assert.deepEqual(unexpected, []);
      console.log(`WEB KEYBOARD PASS: ${viewport.width}×${viewport.height}, permission denial and ready status preserve Back focus, startup disabled shutter skipped, camera error/retake, results/routine/restart`);
      console.log(`WEB CAPTURE PASS: ${viewport.width}×${viewport.height}, actual shutter/encode/decode, dark and bright retake, textured pattern accepted, no stale results`);

      // Initially hidden must not request a camera even if a synthetic click
      // reaches the UI. Sample remains camera-free and available.
      await page.goto(origin + '/?fixture-hidden=1');
      await button('I agree — start scan').click();
      await expectInterrupted();
      assert.equal(await page.evaluate(() => window.cameraRequests), 0);
      await button('Try again').click();
      await expectInterrupted();
      assert.equal(await page.evaluate(() => window.cameraRequests), 0);
      await button('Back to start').click();
      await button('Try a sample scan instead').click();
      await visible('Synthetic sample results');
      await button('See sample routine').click();
      await visible('Synthetic sample routine');
      await setVisibility('visible');
      await visible('Synthetic sample routine');
      assert.equal(await page.evaluate(() => window.cameraRequests), 0);
      await button('Start over').click();

      // Pending preview startup interrupted before acquisition completes.
      // Deliver a synthetic late rejection; SDK resource cancellation is not
      // claimed for unresolved getUserMedia calls or native activity transitions.
      await page.evaluate(() => { window.cameraMode = 'mount-error'; window.releaseCamera = undefined; });
      await button('I agree — start scan').click();
      await visible('Waiting for camera preview…');
      await page.waitForFunction(() => typeof window.releaseCamera === 'function');
      await setVisibility('hidden');
      await expectInterrupted();
      await page.evaluate(() => window.releaseCamera());
      await setVisibility('visible');
      await expectInterrupted();
      assert.equal(await page.evaluate(() => window.cameraRequests), 1);

      // Fresh ready preview interrupted; the already acquired synthetic
      // video track is stopped by the real Expo view unmount cleanup.
      await openReadyPreview('textured', 'Try again');
      assert.equal(await page.evaluate(() => window.cameraRequests), 2);
      await setVisibility('hidden');
      await expectInterrupted();
      await page.waitForFunction(() => window.lastCameraTrack.readyState === 'ended');
      await setVisibility('visible');
      await expectInterrupted();
      assert.equal(await page.evaluate(() => window.cameraRequests), 2);
      await capture('dark', 'Try again');
      await expectRetake(darkMessage);
      assert.equal(await page.evaluate(() => window.cameraRequests), 3);
      await setVisibility('hidden');
      await button('Retake').click();
      await expectInterrupted();
      assert.equal(await page.evaluate(() => window.cameraRequests), 3);
      await button('Back to start').click();
      await button('Try a sample scan instead').click();
      await visible('Synthetic sample results');
      await setVisibility('visible');
      await visible('Synthetic sample results');
      assert.equal(await page.evaluate(() => window.cameraRequests), 3);
      assert.deepEqual(unexpected, []);
      console.log(`WEB CAMERA LIFECYCLE PASS: ${viewport.width}×${viewport.height}, initial hidden/permission/startup/ready interruptions, explicit recovery, ready synthetic track ended, no stale result, sample unaffected`);



    } finally {
      await context.close();
    }
  }
} finally {
  try {
    await browser?.close();
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
