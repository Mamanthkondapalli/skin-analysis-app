/** Mirrors the app's demo-mode path exactly: synthetic capture → measureAll → recommend. */
import { measureAll, syntheticFace, templateLandmarks } from '../packages/vision/src';
import { Catalog, recommend } from '../packages/knowledge/src';
import catalogJson from '../packages/knowledge/data/catalog.json';

const image = syntheticFace({ shine: 0.35, redness: 0.5, darkPatches: 4, texture: 0.4, lesions: 3, seed: 7 });
const result = measureAll(
  image,
  templateLandmarks(image.width, image.height),
  { deviceModel: 'smoke', flashOn: false, timeOfDayHour: 12 },
  new Date().toISOString(),
);
console.log('quality ok:', result.quality.ok, result.quality.issues.map((i) => i.code));
for (const c of ['oiliness', 'redness', 'hyperpigmentation', 'acne'] as const) {
  console.log(`${c}: ${result.attributes[c].score} (conf ${result.attributes[c].confidence})`);
}
const rec = recommend(result.attributes, catalogJson as unknown as Catalog);
console.log('skin type:', rec.skinType);
console.log('primary concerns:', rec.primaryConcerns.map((c) => `${c.concern}=${Math.round(c.score)}`));
console.log('violations:', rec.violations);
console.log('routine:');
for (const s of rec.routine) {
  console.log(`  [${s.time}] ${s.slot}: ${s.product ? s.product.brand + ' — ' + s.product.name : s.ingredientRequirement} (${s.frequencyPerWeek}x/wk)`);
}
if (!result.quality.ok || rec.violations.length > 0 || rec.routine.length < 5) {
  console.error('SMOKE FAIL');
  process.exit(1);
}
console.log('SMOKE PASS');
