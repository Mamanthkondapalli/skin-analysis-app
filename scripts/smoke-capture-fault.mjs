// Build a disposable Expo project with the same app sources and a test-only
// entrypoint; never modify app/index.ts or put fault hooks in its build.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = await mkdtemp(join(root, '.camera-fault-'));
try {
  for (const path of ['App.tsx', 'src', 'assets', 'app.json', 'tsconfig.json', 'test-fixtures']) {
    await cp(join(root, 'app', path), join(fixture, path), { recursive: true });
  }
  const pkg = JSON.parse(await readFile(join(root, 'app/package.json'), 'utf8'));
  await writeFile(join(fixture, 'package.json'), JSON.stringify({ ...pkg, main: 'test-fixtures/capture-fault-entry.ts' }));
  const build = spawnSync(process.execPath, [
    join(root, 'node_modules/expo/bin/cli'), 'export', '-p', 'web', '--max-workers', '2',
  ], { cwd: fixture, stdio: 'inherit', env: { ...process.env, EXPO_OFFLINE: '1' } });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error('Camera fault fixture export failed');
  const smoke = spawnSync(process.execPath, [
    join(root, 'scripts/smoke-web.mjs'), '--capture-fault', join(fixture, 'dist'),
  ], { cwd: root, stdio: 'inherit' });
  if (smoke.error) throw smoke.error;
  if (smoke.status !== 0) throw new Error('Camera fault browser smoke failed');
} finally {
  await rm(fixture, { recursive: true, force: true });
}
