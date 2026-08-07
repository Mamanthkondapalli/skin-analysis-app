/**
 * Calibration study harness. Two modes:
 *
 *   npm run calibrate -- --synthetic
 *     Runs the pipeline over a grid of synthetic captures (exposure × noise
 *     seed) and prints the σ table. Validates the machinery end-to-end with
 *     zero real face images in the repo.
 *
 *   npm run calibrate -- --photos <dir>
 *     The real study: point at 40+ JPEGs of the SAME face across lighting,
 *     time of day, angle and device. Prints the per-concern σ table that
 *     gates all change reporting. Photos stay local; never commit them.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import {
  AttributeVector,
  computeSigma,
  measureAll,
  RawImage,
  syntheticFace,
  templateLandmarks,
} from '../packages/vision/src';

const ctx = { deviceModel: 'calibration', flashOn: false, timeOfDayHour: 12 };

function scanImage(image: RawImage): AttributeVector {
  const lm = templateLandmarks(image.width, image.height);
  return measureAll(image, lm, ctx, new Date().toISOString()).attributes;
}

function printTable(scans: AttributeVector[], label: string) {
  const sigma = computeSigma(scans);
  console.log(`\nσ table — ${label} (${scans.length} scans)\n`);
  console.log('| Concern | σ (score points) | Reporting floor |');
  console.log('|---|---|---|');
  for (const [concern, s] of Object.entries(sigma)) {
    console.log(`| ${concern} | ${s.toFixed(2)} | changes ≤ ${s.toFixed(1)} reported as "no measurable change" |`);
  }
}

const args = process.argv.slice(2);
if (args.includes('--photos')) {
  const dir = args[args.indexOf('--photos') + 1];
  const files = readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f));
  if (files.length < 10) {
    console.error(`Found only ${files.length} JPEGs in ${dir}; the study needs 40+ for a stable σ.`);
    process.exit(1);
  }
  const scans = files.map((f) => {
    const decoded = jpeg.decode(readFileSync(join(dir, f)), { useTArray: true, maxMemoryUsageInMB: 512 });
    return scanImage({
      width: decoded.width,
      height: decoded.height,
      data: new Uint8ClampedArray(decoded.data.buffer, decoded.data.byteOffset, decoded.data.length),
    });
  });
  printTable(scans, `real photo study (${dir})`);
} else {
  const scans: AttributeVector[] = [];
  for (const exposure of [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15]) {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      scans.push(
        scanImage(syntheticFace({ texture: 0.35, shine: 0.25, redness: 0.3, exposure, seed })),
      );
    }
  }
  printTable(scans, 'synthetic variation study — methodology demo, not a real-face σ');
}
