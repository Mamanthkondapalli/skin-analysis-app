export function mean(xs: ArrayLike<number>): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
}

export function stdDev(xs: ArrayLike<number>): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    const d = xs[i] - m;
    s += d * d;
  }
  return Math.sqrt(s / (xs.length - 1));
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Map a raw metric to 0–100 via a logistic curve. `mid` is the raw value that
 * maps to 50; `spread` controls steepness. Per-concern params live with each
 * concern and are refined by the calibration study.
 */
export function toScore(raw: number, mid: number, spread: number): number {
  const s = 100 / (1 + Math.exp(-(raw - mid) / spread));
  return Math.round(s * 10) / 10;
}
