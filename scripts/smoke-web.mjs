// Exercise the actual Expo production export, not a recreation of the UI.
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../app/dist');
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
        window.cameraRequests = 0;
        if (navigator.mediaDevices) {
          navigator.mediaDevices.getUserMedia = async () => {
            window.cameraRequests++;
            throw new Error('Camera must not be requested by the synthetic sample');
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
      await page.goto(origin);
      await button('Try a sample scan instead').waitFor();
      await checkWidth();
      await button('Try a sample scan instead').click();
      await visible('Synthetic sample results');
      await visible('Synthetic example — not measurements of your skin.');
      await hidden('Your skin today');
      await checkWidth();
      await button('See sample routine').click();
      await visible('Synthetic sample routine');
      await visible('Synthetic example — these product suggestions are not personalized to you.');
      await hidden('Your starting routine');
      await visible('Morning');
      await visible('Evening');
      await checkWidth();
      await button('Start over').click();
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
      console.log(`WEB SAMPLE PASS: ${viewport.width}×${viewport.height}, labeled results/routine, restart/reload, no camera or unexpected requests`);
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
