import { stdDev } from './stats';
import { AttributeVector, Concern } from './types';

export const CONCERNS: Concern[] = [
  'oiliness',
  'dryness',
  'redness',
  'hyperpigmentation',
  'pores',
  'fineLines',
  'acne',
];

export type SigmaTable = Record<Concern, number>;

/**
 * Per-concern noise floor from repeated scans of the SAME face under varied
 * conditions (the calibration study: 40+ photos across lighting, time of
 * day, angle, device). σ is the std-dev of the 0–100 score across scans.
 */
export function computeSigma(scans: AttributeVector[]): SigmaTable {
  const out = {} as SigmaTable;
  for (const c of CONCERNS) {
    out[c] = round2(stdDev(scans.map((s) => s[c].score)));
  }
  return out;
}

export interface ChangeReport {
  concern: Concern;
  delta: number;
  sigma: number;
  measurable: boolean;
  /** delta ± band is the honest range shown to the user. */
  band: number;
}

/**
 * Never report a change below the noise floor. Deltas smaller than σ come
 * back measurable=false and the UI must say "no measurable change".
 */
export function assessChange(
  baseline: AttributeVector,
  current: AttributeVector,
  sigma: SigmaTable,
): ChangeReport[] {
  return CONCERNS.map((c) => {
    const delta = round2(current[c].score - baseline[c].score);
    const s = sigma[c];
    return {
      concern: c,
      delta,
      sigma: s,
      measurable: Math.abs(delta) > s,
      band: round2(1.96 * s),
    };
  });
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
